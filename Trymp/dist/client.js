"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Client = void 0;
const ws_1 = require("ws");
const packet_1 = require("./packet");
class Client {
    constructor(id, socket) {
        this.room = null;
        this.objects = new Set();
        this.id = id;
        this.socket = socket;
        const packet = new packet_1.Packet();
        console.log("[Client] Enviando ClientID para o cliente:", this.id);
        packet.writePacketId(packet_1.PacketID.ClientID);
        packet.writeString(this.id);
        this.emit(packet);
    }
    addObject(objectId, raw) {
        this.objects.add(objectId);
        if (this.room)
            this.room.registerObject(objectId, raw);
    }
    removeObject(objectId) {
        this.objects.delete(objectId);
        if (this.room)
            this.room.removeObject(objectId);
    }
    leaveRoom() {
        if (!this.room)
            return;
        // Captura a referência da sala antes de potencialmente limpar client.room
        const room = this.room;
        room.removeClient(this);
        this.objects.forEach((id) => {
            room.removeObject(id);
        });
        this.room = null;
    }
    isOpen() {
        return this.socket.readyState === ws_1.WebSocket.OPEN;
    }
    // Room membership is managed externally by the server via RoomManager
    broadcast(data, includeSelf = false) {
        if (this.room)
            this.room.broadcast(data, includeSelf ? null : this);
    }
    broadcastRaw(data, includeSelf = false) {
        if (this.room)
            this.room.broadcastRaw(data, includeSelf ? null : this);
    }
    emit(data) {
        this.socket.send(data.bytes);
    }
    emitRaw(data) {
        this.socket.send(data);
    }
}
exports.Client = Client;
