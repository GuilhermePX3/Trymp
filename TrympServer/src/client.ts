import { RawData, WebSocket } from "ws"
import { Packet, PacketID } from "./packet"
import Room from "./room"

class Client {
    id: string
    socket: WebSocket
    room: Room | null = null
    objects: Set<string> = new Set<string>()

    constructor(id: string, socket: WebSocket) {
        this.id = id
        this.socket = socket

        const packet = new Packet()

        console.log("[Client] Enviando ClientID para o cliente:", this.id)

        packet.writePacketId(PacketID.ClientID)
        packet.writeString(this.id)
        packet.writeByte(Number(process.env.SEND_RATE) || 32) //tickrate
        this.emit(packet)
    }

    addObject(objectId: string, raw: RawData) {
        this.objects.add(objectId)
        if (this.room) this.room.registerObject(objectId, raw)
    }

    removeObject(objectId: string) {
        this.objects.delete(objectId)
        if (this.room) this.room.removeObject(objectId)
    }

    leaveRoom() {
        if (!this.room) return

        // Captura a referência da sala antes de potencialmente limpar client.room
        const room = this.room
        room.removeClient(this)
        this.objects.forEach((id) => {
            room.removeObject(id)
        })
        this.room = null
    }

    isOpen(): boolean {
        return this.socket.readyState === WebSocket.OPEN
    }

    // Room membership is managed externally by the server via RoomManager

    broadcast(data: Packet, includeSelf: boolean = false): void {
        if (this.room) this.room.broadcast(data, includeSelf ? null : this)
    }

    broadcastRaw(data: RawData, includeSelf: boolean = false): void {
        if (this.room) this.room.broadcastRaw(data, includeSelf ? null : this)
    }

    emit(data: Packet): void {
        this.socket.send(data.bytes)
    }

    emitRaw(data: RawData): void {
        this.socket.send(data)
    }
}

export { Client }
