import express from "express"
import http from "http"
import path from "path"
import type { Client } from "./client"
import { RoomManager } from "./room"

export function createHttpServer() {
    const app = express()
    app.use(express.json())

    // Static files for admin UI
    const publicDir = path.join(__dirname, "../public")
    app.use(express.static(publicDir))

    // API: rooms overview
    app.get("/api/rooms", (req, res) => {
        const rooms = Array.from(RoomManager.rooms.values()).map((room) => ({
            id: room.id,
            clientCount: room.clientCount,
            maxClients: room.maxClientsCount,
            objectCount: room.objectCount,
            tickRateHz: room.tickRateHz,
        }))
        res.json({ rooms })
    })

    // API: room details
    app.get("/api/rooms/:id", (req, res) => {
        const room = RoomManager.rooms.get(req.params.id)
        if (!room) return res.status(404).json({ error: "room_not_found" })
        const clients = room.listClients().map((c: Client) => ({ id: c.id }))
        res.json({
            id: room.id,
            clientCount: room.clientCount,
            maxClients: room.maxClientsCount,
            objectCount: room.objectCount,
            tickRateHz: room.tickRateHz,
            clients,
        })
    })

    // API: set max clients
    app.post("/api/rooms/:id/slots", (req, res) => {
        const room = RoomManager.rooms.get(req.params.id)
        if (!room) return res.status(404).json({ error: "room_not_found" })
        const { maxClients } = req.body || {}
        if (typeof maxClients !== "number") {
            return res.status(400).json({ error: "invalid_maxClients" })
        }
        room.setMaxClients(maxClients)
        res.json({ ok: true, maxClients: room.maxClientsCount })
    })

    // API: kick client (disconnect websocket)
    app.post("/api/rooms/:id/kick/:clientId", (req, res) => {
        const room = RoomManager.rooms.get(req.params.id)
        if (!room) return res.status(404).json({ error: "room_not_found" })
        const target = room
            .listClients()
            .find((c) => c.id === req.params.clientId)
        if (!target) return res.status(404).json({ error: "client_not_found" })
        try {
            // Closing the socket will trigger server ws 'close' handler -> client.leaveRoom()
            target.socket.close(1000, "kicked_by_admin")
            res.json({ ok: true })
        } catch (e) {
            res.status(500).json({ error: "kick_failed", detail: String(e) })
        }
    })

    // API: set tick rate (Hz)
    app.post("/api/rooms/:id/tick", (req, res) => {
        const room = RoomManager.rooms.get(req.params.id)
        if (!room) return res.status(404).json({ error: "room_not_found" })
        const { tickRateHz } = req.body || {}
        if (typeof tickRateHz !== "number") {
            return res.status(400).json({ error: "invalid_tickRateHz" })
        }
        room.setTickRate(tickRateHz)
        res.json({ ok: true, tickRateHz: room.tickRateHz })
    })

    // Root: serve index.html (admin UI)
    app.get("/", (req, res) => {
        res.sendFile(path.join(publicDir, "index.html"))
    })

    const server = http.createServer(app)
    return server
}
