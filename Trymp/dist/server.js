"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const ws_1 = require("ws");
const client_1 = require("./client");
const http_1 = require("./http");
const packet_1 = require("./packet");
const room_1 = require("./room");
const util_1 = require("./util");
dotenv_1.default.config();
// HTTP server (Express + static) is configured in a separate module
const server = (0, http_1.createHttpServer)();
const wss = new ws_1.WebSocketServer({ server });
wss.on("connection", (ws) => {
    const myClient = new client_1.Client((0, util_1.GenerateUniqueID)(), ws);
    // Atribui automaticamente uma sala ao conectar
    const room = room_1.RoomManager.joinRandomRoom(myClient);
    console.log("[Servidor] Novo cliente conectado: ", myClient.id);
    // Envia o tick rate atual da sala para o cliente alinhar sua taxa de envio
    try {
        const cfg = new packet_1.Packet();
        cfg.writePacketId(packet_1.PacketID.TickRate);
        cfg.writeFloat(room.tickRateHz);
        myClient.emit(cfg);
    }
    catch { }
    ws.on("message", (message) => {
        //console.log("[Servidor] Mensagem recebida do cliente:", message)
        const packet = new packet_1.Packet(message);
        switch (packet.readPacketId()) {
            case packet_1.PacketID.ObjectData: {
                // Persiste último snapshot como 'prop' reservada (tipo 0) para replay em novos clientes
                const snap = new packet_1.Packet(message);
                snap.readPacketId(); // ObjectData
                const rid = snap.readString();
                myClient.room?.updateObjectProp(rid, 0, message);
                // Envia para todos da sala.
                myClient.broadcastRaw(message, true);
                break;
            }
            case packet_1.PacketID.ObjectProps: {
                // Persiste props por objeto (para novos clientes) e envia para todos da sala
                const snap = new packet_1.Packet(message);
                snap.readPacketId(); // ObjectProps
                const rid = snap.readString();
                const propType = snap.readByte();
                myClient.room?.updateObjectProp(rid, propType, message);
                myClient.broadcastRaw(message, true);
                break;
            }
            case packet_1.PacketID.ObjectActive: {
                //Envia para todos da sala.
                myClient.broadcastRaw(message, true);
                break;
            }
            case packet_1.PacketID.ClientID: {
                const clientId = packet.readString();
                console.log(`[Servidor] Cliente ID recebido (eco): ${clientId}`);
                break;
            }
            case packet_1.PacketID.RegisterObjectID: {
                const objectId = packet.readInt();
                // Lê e ignora o prefabId (int16)
                packet.readInt16();
                const remoteId = (0, util_1.GenerateUniqueID)();
                const registerResponse = new packet_1.Packet();
                registerResponse.writePacketId(packet_1.PacketID.RegisterObjectID);
                registerResponse.writeInt(objectId);
                registerResponse.writeString(remoteId);
                myClient.emit(registerResponse);
                break;
            }
            case packet_1.PacketID.InstantiateRemoteObject: {
                console.log("[Servidor] Recebeu InstantiateRemoteObject");
                const pid = packet.readInt16(); // prefabId
                const rid = packet.readString(); // remoteId
                // guarda o pacote bruto de instanciacao na sala para novos clientes
                myClient.addObject(rid, message);
                console.log("[Servidor] Object:", {
                    prefabId: pid,
                    remoteId: rid,
                });
                myClient.broadcastRaw(message);
                break;
            }
            case packet_1.PacketID.DeleteRemoteObject: {
                const rid = packet.readString();
                console.log("[Servidor] DeleteRemoteObject:", rid);
                myClient.removeObject(rid);
                break;
            }
        }
    });
    ws.on("close", () => {
        myClient.leaveRoom();
        console.log("[Servidor] Cliente desconectado:", myClient.id);
    });
    ws.on("error", (err) => {
        console.error("[Servidor] Erro no WebSocket:", err);
    });
});
const PORT = process.env.PORT || 8080;
server.listen(PORT, () => {
    console.log("Dashboard:", `http://localhost:${PORT} | http://${process.env.LOCAL_IP || "localhost"}:${PORT}`);
    console.log("Websocket:", `ws://localhost:${PORT} | ws://${process.env.LOCAL_IP || "localhost"}:${PORT}`);
});
