import dotenv from "dotenv"
import { WebSocketServer } from "ws"
import { Client } from "./client"
import { createHttpServer } from "./http"
import { Packet, PacketID } from "./packet"
import { RoomManager } from "./room"
import { GenerateUniqueID } from "./util"

dotenv.config()

// HTTP server (Express + static) is configured in a separate module
const server = createHttpServer()
const wss = new WebSocketServer({ server })

wss.on("connection", (ws) => {
    const myClient = new Client(GenerateUniqueID(), ws)
    // Atribui automaticamente uma sala ao conectar
    const room = RoomManager.joinRandomRoom(myClient)

    console.log("[Servidor] Novo cliente conectado: ", myClient.id)

    // Envia o tick rate atual da sala para o cliente alinhar sua taxa de envio
    try {
        const cfg = new Packet()
        cfg.writePacketId(PacketID.TickRate)
        cfg.writeFloat(room.tickRateHz)
        myClient.emit(cfg)
    } catch {}

    ws.on("message", (message) => {
        //console.log("[Servidor] Mensagem recebida do cliente:", message)

        const packet = new Packet(message as Uint8Array)

        switch (packet.readPacketId()) {
            case PacketID.ObjectData: {
                // Persiste último snapshot como 'prop' reservada (tipo 0) para replay em novos clientes
                const snap = new Packet(message as Uint8Array)
                snap.readPacketId() // ObjectData
                const rid = snap.readString()
                myClient.room?.updateObjectProp(rid, 0, message)

                // Envia para todos da sala.
                myClient.broadcastRaw(message, true)
                break
            }
            case PacketID.ObjectProps: {
                // Persiste props por objeto (para novos clientes) e envia para todos da sala
                const snap = new Packet(message as Uint8Array)
                snap.readPacketId() // ObjectProps
                const rid = snap.readString()
                const propType = snap.readByte()

                myClient.room?.updateObjectProp(rid, propType, message)
                myClient.broadcastRaw(message, true)
                break
            }
            case PacketID.ObjectActive: {
                //Envia para todos da sala.
                myClient.broadcastRaw(message, true)
                break
            }
            case PacketID.ClientID: {
                const clientId = packet.readString()
                console.log(`[Servidor] Cliente ID recebido (eco): ${clientId}`)
                break
            }
            case PacketID.RegisterObjectID: {
                const objectId = packet.readInt()
                // Lê e ignora o prefabId (int16)
                packet.readInt16()
                const remoteId = GenerateUniqueID()

                const registerResponse = new Packet()

                registerResponse.writePacketId(PacketID.RegisterObjectID)
                registerResponse.writeInt(objectId)
                registerResponse.writeString(remoteId)
                myClient.emit(registerResponse)
                break
            }
            case PacketID.InstantiateRemoteObject: {
                console.log("[Servidor] Recebeu InstantiateRemoteObject")
                const pid = packet.readInt16() // prefabId
                const rid = packet.readString() // remoteId

                // guarda o pacote bruto de instanciacao na sala para novos clientes
                myClient.addObject(rid, message)

                console.log("[Servidor] Object:", {
                    prefabId: pid,
                    remoteId: rid,
                })

                myClient.broadcastRaw(message)

                break
            }
            case PacketID.DeleteRemoteObject: {
                const rid = packet.readString()
                console.log("[Servidor] DeleteRemoteObject:", rid)

                myClient.removeObject(rid)

                break
            }
        }
    })

    ws.on("close", () => {
        myClient.leaveRoom()
        console.log("[Servidor] Cliente desconectado:", myClient.id)
    })

    ws.on("error", (err) => {
        console.error("[Servidor] Erro no WebSocket:", err)
    })
})

const PORT = process.env.PORT || 8080

server.listen(PORT, () => {
    console.log(
        "Dashboard:",
        `http://localhost:${PORT} | http://${
            process.env.LOCAL_IP || "localhost"
        }:${PORT}`
    )
    console.log(
        "Websocket:",
        `ws://localhost:${PORT} | ws://${
            process.env.LOCAL_IP || "localhost"
        }:${PORT}`
    )
})
