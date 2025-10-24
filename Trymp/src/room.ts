import { RawData } from "ws"
import { Client } from "./client"
import { Packet, PacketID } from "./packet"

// Local ID generator for Room IDs (avoids circular imports)
const roomGeneratedIDs: Set<string> = new Set()
function GenerateUniqueID(): string {
    let uniqueID: string
    do {
        uniqueID = Math.floor(Math.random() * 1e9).toString()
    } while (roomGeneratedIDs.has(uniqueID))
    roomGeneratedIDs.add(uniqueID)
    return uniqueID
}

export class RoomManager {
    static rooms: Map<string, Room> = new Map<string, Room>()

    static createRoom(): Room {
        const room = new Room()
        this.rooms.set(room.id, room)
        return room
    }

    static joinRandomRoom(client: Client): Room {
        // Filtrar salas que não estão cheias
        const availableRooms = Array.from(this.rooms.values()).filter(
            (room) => !room.isFull()
        )

        if (availableRooms.length === 0) {
            const newRoom = this.createRoom()
            newRoom.addClient(client)
            this.rooms.set(newRoom.id, newRoom)
            return newRoom
        } else {
            const randomIndex = Math.floor(
                Math.random() * availableRooms.length
            )
            const selectedRoom = availableRooms[randomIndex]
            selectedRoom.addClient(client)
            return selectedRoom
        }
    }

    static changeRoom(client: Client, newRoom: Room): void {
        for (const room of this.rooms.values()) {
            if (room.hasClient(client)) {
                room.removeClient(client)
                newRoom.addClient(client)
                return
            }
        }
    }
}

interface ObjectState {
    data: RawData
    // propType(byte) -> raw Packet of ObjectProps
    props: Map<number, RawData>
}

class Room {
    private roomId: string
    private clients: Set<Client> = new Set<Client>()
    // Pacote bruto de Instantiate por objeto
    public objects: Map<string, RawData> = new Map<string, RawData>()
    // Estado de propriedades por objeto (armazenar último pacote bruto por prop)
    private objectProps: Map<string, Map<number, RawData>> = new Map()
    private maxClients: number = Number(process.env.MAX_ROOM_CLIENTS) || 16
    public _tickRateHz: number = 10

    constructor() {
        this.roomId = GenerateUniqueID()
    }

    // Getters públicos para inspeção
    public get id(): string {
        return this.roomId
    }

    public get clientCount(): number {
        return this.clients.size
    }

    public get maxClientsCount(): number {
        return this.maxClients
    }

    public get objectCount(): number {
        return this.objects.size
    }

    public isFull(): boolean {
        return this.clients.size >= this.maxClients
    }

    public hasClient(client: Client): boolean {
        return this.clients.has(client)
    }

    // Admin helpers
    public listClients(): Client[] {
        return Array.from(this.clients)
    }

    public setMaxClients(n: number) {
        const val = Math.max(1, Math.floor(n))
        this.maxClients = val
    }

    public get tickRateHz(): number {
        return this._tickRateHz
    }

    public setTickRate(rate: number) {
        const clamped = Math.max(1, Math.min(240, Math.floor(rate)))
        this._tickRateHz = clamped
        // Broadcast new tick rate to all clients in this room
        const p = new Packet()
        p.writePacketId(PacketID.TickRate)
        p.writeFloat(this._tickRateHz)
        this.broadcast(p)
    }

    public addClient(client: Client): void {
        this.clients.add(client)
        client.room = this
        this.onClientJoin(client)
    }

    public removeClient(client: Client): void {
        this.clients.delete(client)
        if (client.room === this) client.room = null

        if (this.clients.size === 0) {
            RoomManager.rooms.delete(this.roomId)
        }
    }

    public removeObject(objectId: string): void {
        if (!this.objects.has(objectId)) {
            return
        }

        // Notifica clientes da sala sobre a remoção
        const data = new Packet()
        data.writePacketId(PacketID.DeleteRemoteObject)
        data.writeString(objectId)
        this.broadcast(data)

        // Remove dos estados armazenados
        if (this.objects.has(objectId)) this.objects.delete(objectId)
        if (this.objectProps.has(objectId)) this.objectProps.delete(objectId)
    }

    private onClientJoin(client: Client): void {
        // Ao cliente entrar em uma sala, ele deve receber os objetos existentes na sala
        // Aguarda o socket estar aberto e dá um pequeno atraso para garantir ordem/handlers do cliente (Unity)
        const replay = () => {
            if (!client.isOpen()) {
                setTimeout(replay, 100)
                return
            }

            this.objects.forEach((data, objId) => {
                // 1) Instantiate
                client.emitRaw(data)
                // 2) Repassa props persistidos (se existirem)
                //    Observação: propType=0 é reservado para último ObjectData (snapshot)
                const props = this.objectProps.get(objId)
                if (props) {
                    props.forEach((raw) => client.emitRaw(raw))
                }
            })
        }

        setTimeout(replay, 150)
    }

    public broadcast(packet: Packet, sender: Client | null = null): void {
        this.clients.forEach((client) => {
            if (sender && client.id === sender.id) return

            if (client.isOpen()) client.emit(packet)
        })
    }

    public broadcastRaw(data: RawData, sender: Client | null = null): void {
        this.clients.forEach((client) => {
            if (sender && client.id === sender.id) return

            if (client.isOpen()) client.emitRaw(data)
        })
    }

    public registerObject(objectId: string, instantiateRaw: RawData): void {
        this.objects.set(objectId, instantiateRaw)
    }

    public updateObjectProp(
        objectId: string,
        propType: number,
        raw: RawData
    ): void {
        let entry = this.objectProps.get(objectId)
        if (!entry) {
            entry = new Map<number, RawData>()
            this.objectProps.set(objectId, entry)
        }
        entry.set(propType, raw)
    }
}

export default Room
