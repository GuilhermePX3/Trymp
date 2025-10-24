"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RoomManager = void 0;
const packet_1 = require("./packet");
// Local ID generator for Room IDs (avoids circular imports)
const roomGeneratedIDs = new Set();
function GenerateUniqueID() {
    let uniqueID;
    do {
        uniqueID = Math.floor(Math.random() * 1e9).toString();
    } while (roomGeneratedIDs.has(uniqueID));
    roomGeneratedIDs.add(uniqueID);
    return uniqueID;
}
class RoomManager {
    static createRoom() {
        const room = new Room();
        this.rooms.set(room.id, room);
        return room;
    }
    static joinRandomRoom(client) {
        // Filtrar salas que não estão cheias
        const availableRooms = Array.from(this.rooms.values()).filter((room) => !room.isFull());
        if (availableRooms.length === 0) {
            const newRoom = this.createRoom();
            newRoom.addClient(client);
            this.rooms.set(newRoom.id, newRoom);
            return newRoom;
        }
        else {
            const randomIndex = Math.floor(Math.random() * availableRooms.length);
            const selectedRoom = availableRooms[randomIndex];
            selectedRoom.addClient(client);
            return selectedRoom;
        }
    }
    static changeRoom(client, newRoom) {
        for (const room of this.rooms.values()) {
            if (room.hasClient(client)) {
                room.removeClient(client);
                newRoom.addClient(client);
                return;
            }
        }
    }
}
exports.RoomManager = RoomManager;
RoomManager.rooms = new Map();
class Room {
    constructor() {
        this.clients = new Set();
        // Pacote bruto de Instantiate por objeto
        this.objects = new Map();
        // Estado de propriedades por objeto (armazenar último pacote bruto por prop)
        this.objectProps = new Map();
        this.maxClients = Number(process.env.MAX_ROOM_CLIENTS) || 16;
        this._tickRateHz = 10;
        this.roomId = GenerateUniqueID();
    }
    // Getters públicos para inspeção
    get id() {
        return this.roomId;
    }
    get clientCount() {
        return this.clients.size;
    }
    get maxClientsCount() {
        return this.maxClients;
    }
    get objectCount() {
        return this.objects.size;
    }
    isFull() {
        return this.clients.size >= this.maxClients;
    }
    hasClient(client) {
        return this.clients.has(client);
    }
    // Admin helpers
    listClients() {
        return Array.from(this.clients);
    }
    setMaxClients(n) {
        const val = Math.max(1, Math.floor(n));
        this.maxClients = val;
    }
    get tickRateHz() {
        return this._tickRateHz;
    }
    setTickRate(rate) {
        const clamped = Math.max(1, Math.min(240, Math.floor(rate)));
        this._tickRateHz = clamped;
        // Broadcast new tick rate to all clients in this room
        const p = new packet_1.Packet();
        p.writePacketId(packet_1.PacketID.TickRate);
        p.writeFloat(this._tickRateHz);
        this.broadcast(p);
    }
    addClient(client) {
        this.clients.add(client);
        client.room = this;
        this.onClientJoin(client);
    }
    removeClient(client) {
        this.clients.delete(client);
        if (client.room === this)
            client.room = null;
        if (this.clients.size === 0) {
            RoomManager.rooms.delete(this.roomId);
        }
    }
    removeObject(objectId) {
        if (!this.objects.has(objectId)) {
            return;
        }
        // Notifica clientes da sala sobre a remoção
        const data = new packet_1.Packet();
        data.writePacketId(packet_1.PacketID.DeleteRemoteObject);
        data.writeString(objectId);
        this.broadcast(data);
        // Remove dos estados armazenados
        if (this.objects.has(objectId))
            this.objects.delete(objectId);
        if (this.objectProps.has(objectId))
            this.objectProps.delete(objectId);
    }
    onClientJoin(client) {
        // Ao cliente entrar em uma sala, ele deve receber os objetos existentes na sala
        // Aguarda o socket estar aberto e dá um pequeno atraso para garantir ordem/handlers do cliente (Unity)
        const replay = () => {
            if (!client.isOpen()) {
                setTimeout(replay, 100);
                return;
            }
            this.objects.forEach((data, objId) => {
                // 1) Instantiate
                client.emitRaw(data);
                // 2) Repassa props persistidos (se existirem)
                //    Observação: propType=0 é reservado para último ObjectData (snapshot)
                const props = this.objectProps.get(objId);
                if (props) {
                    props.forEach((raw) => client.emitRaw(raw));
                }
            });
        };
        setTimeout(replay, 150);
    }
    broadcast(packet, sender = null) {
        this.clients.forEach((client) => {
            if (sender && client.id === sender.id)
                return;
            if (client.isOpen())
                client.emit(packet);
        });
    }
    broadcastRaw(data, sender = null) {
        this.clients.forEach((client) => {
            if (sender && client.id === sender.id)
                return;
            if (client.isOpen())
                client.emitRaw(data);
        });
    }
    registerObject(objectId, instantiateRaw) {
        this.objects.set(objectId, instantiateRaw);
    }
    updateObjectProp(objectId, propType, raw) {
        let entry = this.objectProps.get(objectId);
        if (!entry) {
            entry = new Map();
            this.objectProps.set(objectId, entry);
        }
        entry.set(propType, raw);
    }
}
exports.default = Room;
