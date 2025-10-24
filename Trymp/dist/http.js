"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createHttpServer = createHttpServer;
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const path_1 = __importDefault(require("path"));
const room_1 = require("./room");
function createHttpServer() {
    const app = (0, express_1.default)();
    app.use(express_1.default.json());
    // Static files for admin UI
    const publicDir = path_1.default.join(__dirname, "../public");
    app.use(express_1.default.static(publicDir));
    // API: rooms overview
    app.get("/api/rooms", (req, res) => {
        const rooms = Array.from(room_1.RoomManager.rooms.values()).map((room) => ({
            id: room.id,
            clientCount: room.clientCount,
            maxClients: room.maxClientsCount,
            objectCount: room.objectCount,
            tickRateHz: room.tickRateHz,
        }));
        res.json({ rooms });
    });
    // API: room details
    app.get("/api/rooms/:id", (req, res) => {
        const room = room_1.RoomManager.rooms.get(req.params.id);
        if (!room)
            return res.status(404).json({ error: "room_not_found" });
        const clients = room.listClients().map((c) => ({ id: c.id }));
        res.json({
            id: room.id,
            clientCount: room.clientCount,
            maxClients: room.maxClientsCount,
            objectCount: room.objectCount,
            tickRateHz: room.tickRateHz,
            clients,
        });
    });
    // API: set max clients
    app.post("/api/rooms/:id/slots", (req, res) => {
        const room = room_1.RoomManager.rooms.get(req.params.id);
        if (!room)
            return res.status(404).json({ error: "room_not_found" });
        const { maxClients } = req.body || {};
        if (typeof maxClients !== "number") {
            return res.status(400).json({ error: "invalid_maxClients" });
        }
        room.setMaxClients(maxClients);
        res.json({ ok: true, maxClients: room.maxClientsCount });
    });
    // API: kick client (disconnect websocket)
    app.post("/api/rooms/:id/kick/:clientId", (req, res) => {
        const room = room_1.RoomManager.rooms.get(req.params.id);
        if (!room)
            return res.status(404).json({ error: "room_not_found" });
        const target = room
            .listClients()
            .find((c) => c.id === req.params.clientId);
        if (!target)
            return res.status(404).json({ error: "client_not_found" });
        try {
            // Closing the socket will trigger server ws 'close' handler -> client.leaveRoom()
            target.socket.close(1000, "kicked_by_admin");
            res.json({ ok: true });
        }
        catch (e) {
            res.status(500).json({ error: "kick_failed", detail: String(e) });
        }
    });
    // API: set tick rate (Hz)
    app.post("/api/rooms/:id/tick", (req, res) => {
        const room = room_1.RoomManager.rooms.get(req.params.id);
        if (!room)
            return res.status(404).json({ error: "room_not_found" });
        const { tickRateHz } = req.body || {};
        if (typeof tickRateHz !== "number") {
            return res.status(400).json({ error: "invalid_tickRateHz" });
        }
        room.setTickRate(tickRateHz);
        res.json({ ok: true, tickRateHz: room.tickRateHz });
    });
    // Root: serve index.html (admin UI)
    app.get("/", (req, res) => {
        res.sendFile(path_1.default.join(publicDir, "index.html"));
    });
    const server = http_1.default.createServer(app);
    return server;
}
