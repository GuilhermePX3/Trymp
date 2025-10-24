// Simple admin UI + light WebSocket client simulator for the rooms server
// Compatible with the server Packet format used in this project

const SERVER_HTTP = window.location.origin.replace(/:\d+$/, ":8080")
const SERVER_WS = SERVER_HTTP.replace(/^http/, "ws")

const logsEl = document.getElementById("logs")
const roomsListEl = document.getElementById("roomsList")
const clientsEl = document.getElementById("clients")

// PacketID mapping aligned with server/src/packet.ts
const PID = {
    ClientID: 10,
    InstantiateRemoteObject: 11,
    DeleteRemoteObject: 12,
    RegisterObjectID: 15,
    ObjectInstance: 16,
    ObjectActive: 17,
    ObjectData: 18,
    ObjectProps: 19,
}
function log(msg) {
    const now = new Date().toISOString().substr(11, 8)
    const newLine = `[${now}] ${msg}`

    // Split existing lines, remove trailing empty element caused by final newline
    const existingLines = logsEl.textContent
        ? logsEl.textContent.split("\n")
        : []
    if (existingLines.length && existingLines[existingLines.length - 1] === "")
        existingLines.pop()

    // Prepend new line and cap to 30 lines
    const lines = [newLine, ...existingLines].slice(0, 30)

    // Rebuild text (ensure trailing newline as before)
    logsEl.textContent = lines.join("\n") + "\n"
}

async function fetchRooms() {
    try {
        const res = await fetch(`${SERVER_HTTP}/api/rooms`)
        const json = await res.json()
        renderRooms(json.rooms || [])
    } catch (err) {
        log("Failed to fetch rooms: " + err)
    }
}

function renderRooms(rooms) {
    roomsListEl.innerHTML = ""
    rooms.forEach((r) => {
        const card = document.createElement("div")
        card.className = "room-card bg-gray-800 p-3 rounded shadow"
        card.innerHTML = `
            <div class="flex items-start justify-between">
                <div>
                    <div class="font-semibold text-lg text-gray-100">${
                        r.id
                    }</div>
                    <div class="text-sm text-gray-400 mt-1">Clients: <span class="font-medium text-gray-100">${
                        r.clientCount
                    }</span> • Max: ${r.maxClients} • Objects: ${
            r.objectCount
        } • Tick: ${r.tickRateHz ?? "-"} Hz</div>
                </div>
                <div class="flex items-center space-x-2">
                    <button class="btn-room-view bg-blue-600 hover:bg-blue-700 text-white px-2 py-1 rounded" data-room="${
                        r.id
                    }" aria-label="View clients for room ${r.id}">▸</button>
                    <button class="btn-room-setmax bg-blue-600 hover:bg-blue-700 text-white px-2 py-1 rounded" data-room="${
                        r.id
                    }">Set Max</button>
                    <button class="btn-room-settick bg-blue-600 hover:bg-blue-700 text-white px-2 py-1 rounded" data-room="${
                        r.id
                    }">Set Tick</button>
                </div>
            </div>
            <div id="room-clients-${
                r.id
            }" class="room-clients mt-3 hidden bg-gray-900 p-2 rounded">
                <div class="mb-2">
                    <button class="refresh-clients bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded" data-room="${
                        r.id
                    }">Refresh Clients</button>
                </div>
                <div class="clients-container text-gray-200">Loading...</div>
            </div>
        `

        // attach per-card listeners
        const btnView = card.querySelector(".btn-room-view")
        const btnSetMax = card.querySelector(".btn-room-setmax")
        const btnSetTick = card.querySelector(".btn-room-settick")
        const btnRefresh = card.querySelector(".refresh-clients")

        btnView.addEventListener("click", (e) => {
            const roomId = e.currentTarget.getAttribute("data-room")
            toggleRoomDetails(roomId)
        })

        btnRefresh.addEventListener("click", (e) => {
            const roomId = e.currentTarget.getAttribute("data-room")
            fetchRoomClients(roomId)
        })

        btnSetMax.addEventListener("click", async (e) => {
            const roomId = e.currentTarget.getAttribute("data-room")
            const val = prompt("New max clients (>=1):", "2")
            if (!val) return
            const n = parseInt(val, 10)
            if (!Number.isFinite(n) || n < 1) {
                alert("Invalid number")
                return
            }
            await adminRoomSetMax(roomId, n)
            await fetchRooms()
        })

        btnSetTick.addEventListener("click", async (e) => {
            const roomId = e.currentTarget.getAttribute("data-room")
            const val = prompt("New tick rate (Hz, 1-240):", "10")
            if (!val) return
            const n = parseFloat(val)
            if (!Number.isFinite(n) || n < 1 || n > 240) {
                alert("Invalid tick rate (1-240 Hz)")
                return
            }
            await adminRoomSetTick(roomId, n)
            await fetchRooms()
        })

        roomsListEl.appendChild(card)
    })
}

// Packet builder / parser (minimal, matching server binary protocol)
function createPacket() {
    const bytes = []
    let pos = 0
    return {
        writeByte(v) {
            bytes.push(v & 0xff)
        },
        writePacketId(id) {
            this.writeByte(id)
        },
        writeInt(v) {
            const a = new Int32Array([v])
            const b = new Uint8Array(a.buffer)
            bytes.push(...b)
        },
        writeInt16(v) {
            const a = new Int16Array([v])
            const b = new Uint8Array(a.buffer)
            bytes.push(...b)
        },
        writeFloat(v) {
            const a = new Float32Array([v])
            const b = new Uint8Array(a.buffer)
            bytes.push(...b)
        },
        writeString(s) {
            const enc = new TextEncoder()
            const sb = enc.encode(s)
            this.writeInt16(sb.length)
            bytes.push(...sb)
        },
        writeVector3(vec) {
            this.writeFloat(vec.x)
            this.writeFloat(vec.y)
            this.writeFloat(vec.z)
        },
        toUint8() {
            return new Uint8Array(bytes)
        },
    }
}

function parsePacket(uint8) {
    const data = Array.from(uint8)
    let pos = 0
    function readByte() {
        if (pos >= data.length) throw "oob"
        return data[pos++]
    }
    function readInt16() {
        const lo = data[pos++]
        const hi = data[pos++]
        return (hi << 8) | lo
    }
    function readInt() {
        const b0 = data[pos++],
            b1 = data[pos++],
            b2 = data[pos++],
            b3 = data[pos++]
        return (b3 << 24) | (b2 << 16) | (b1 << 8) | b0
    }
    function readString() {
        const len = readInt16()
        const bytes = data.slice(pos, pos + len)
        pos += len
        return new TextDecoder().decode(new Uint8Array(bytes))
    }

    try {
        const pid = readByte()
        return { pid, readString, readInt, readInt16, pos }
    } catch (e) {
        return { error: e }
    }
}

// Browser clients created by the admin UI
const browserClients = []

function createBrowserClient() {
    const id = Math.floor(Math.random() * 1e9).toString()
    const ws = new WebSocket(SERVER_WS)
    ws.binaryType = "arraybuffer"
    const client = { id, ws, el: createClientElement(id, null) }
    clientsEl.appendChild(client.el)

    ws.onopen = () => {
        log(`WS open for client ${id}`)
        // send ClientID packet (id)
        const p = createPacket()
        p.writePacketId(PID.ClientID)
        p.writeString(id)
        ws.send(p.toUint8())
        updateClientStatus(client, "connected")
    }

    ws.onmessage = (ev) => {
        const arr = new Uint8Array(ev.data)
        const parsed = parsePacket(arr)
        if (parsed.error) {
            log(`Client ${id} received malformed packet (${arr.length} bytes)`)
            return
        }
        log(`Client ${id} received pid=${parsed.pid}`)
        appendClientLog(client, `IN pid=${parsed.pid} raw=${arr.length}B`)
        // pass into UI for potential further handling
        handleClientMessage(client, parsed, arr)
    }

    ws.onclose = () => {
        log(`WS closed for client ${id}`)
        updateClientStatus(client, "closed")
    }

    ws.onerror = (e) => {
        log(`WS error for client ${id}`)
        updateClientStatus(client, "error")
    }

    browserClients.push(client)
}

function createClientElement(id, status) {
    const box = document.createElement("div")
    box.className = "border border-gray-600 p-2 mt-2 bg-gray-900"
    box.innerHTML = `
        <b>${id}</b> <span class="status">(connecting)</span>
        <div class="mt-2">
            <button class="btn-register bg-blue-600 text-white px-2 py-1 rounded">Register Obj</button>
            <button class="btn-instantiate bg-blue-600 text-white px-2 py-1 rounded">Instantiate</button>
            <button class="btn-send-prop bg-blue-600 text-white px-2 py-1 rounded">Send Prop (color)</button>
            <button class="btn-close bg-red-600 text-white px-2 py-1 rounded">Close</button>
        </div>
        <pre class="clog h-20 overflow-auto bg-black p-1.5 mt-2"></pre>
    `
    const btnRegister = box.querySelector(".btn-register")
    const btnInstantiate = box.querySelector(".btn-instantiate")
    const btnProp = box.querySelector(".btn-send-prop")
    const btnClose = box.querySelector(".btn-close")
    const statusEl = box.querySelector(".status")
    const clog = box.querySelector(".clog")

    btnRegister.onclick = () => {
        // send RegisterObjectID(instanceId:int, prefabIndex:int16)
        const instanceId = Math.floor(Math.random() * 1e9)
        const prefabIndex = 0
        const p = createPacket()
        p.writePacketId(PID.RegisterObjectID) // RegisterObjectID
        p.writeInt(instanceId)
        p.writeInt16(prefabIndex)
        const client = browserClients.find((c) => c.el === box)
        if (client && client.ws && client.ws.readyState === WebSocket.OPEN) {
            client.ws.send(p.toUint8())
            appendClientLog(
                client,
                `OUT Register instance=${instanceId} prefab=${prefabIndex}`
            )
        }
    }

    btnInstantiate.onclick = () => {
        // prompt for prefab id and remote id
        const prefab = parseInt(prompt("Prefab index (int16)", "0") || "0")
        const remoteId = prompt("Remote ID (string)", "")
        if (!remoteId) return
        const p = createPacket()
        p.writePacketId(PID.InstantiateRemoteObject) // InstantiateRemoteObject
        p.writeInt16(prefab)
        p.writeString(remoteId)
        const client = browserClients.find((c) => c.el === box)
        if (client && client.ws && client.ws.readyState === WebSocket.OPEN) {
            client.ws.send(p.toUint8())
            appendClientLog(
                client,
                `OUT Instantiate prefab=${prefab} remote=${remoteId}`
            )
        }
    }

    btnProp.onclick = () => {
        // send ObjectProps: pid, remoteId, propType(byte), payload
        const remoteId = prompt("Remote ID to send prop for", "")
        if (!remoteId) return
        const propType = 1 // color
        const p = createPacket()
        p.writePacketId(PID.ObjectProps) // ObjectProps
        p.writeString(remoteId)
        p.writeByte(propType)
        // write a color as three floats
        const color = { r: Math.random(), g: Math.random(), b: Math.random() }
        p.writeFloat(color.r)
        p.writeFloat(color.g)
        p.writeFloat(color.b)
        const client = browserClients.find((c) => c.el === box)
        if (client && client.ws && client.ws.readyState === WebSocket.OPEN) {
            client.ws.send(p.toUint8())
            appendClientLog(
                client,
                `OUT Prop remote=${remoteId} type=${propType} color=${JSON.stringify(
                    color
                )}`
            )
        }
    }

    btnClose.onclick = () => {
        const client = browserClients.find((c) => c.el === box)
        if (client) client.ws.close()
    }

    return box
}

function updateClientStatus(client, status) {
    const statusEl = client.el.querySelector(".status")
    statusEl.textContent = `(${status})`
}

function appendClientLog(client, msg) {
    const clog = client.el.querySelector(".clog")
    clog.textContent =
        `${new Date().toLocaleTimeString()} - ${msg}\n` + clog.textContent
}

function handleClientMessage(client, parsed, raw) {
    // Very small parser to extract common packet types
    const pid = parsed.pid
    if (pid === PID.RegisterObjectID) {
        // RegisterObjectID response
        const sid = parsed.readInt()
        const remoteId = parsed.readString()
        appendClientLog(
            client,
            `IN Register response: instance=${sid} remote=${remoteId}`
        )
    } else if (pid === PID.InstantiateRemoteObject) {
        appendClientLog(client, `IN InstantiateRemoteObject`)
    } else if (pid === PID.ObjectProps) {
        appendClientLog(client, `IN ObjectProps`)
    } else if (pid === PID.ClientID) {
        // ClientID echo
        const cid = parsed.readString()
        appendClientLog(client, `IN ClientID: ${cid}`)
    } else {
        appendClientLog(client, `IN pid=${pid}`)
    }
}

// events
document.getElementById("refreshRooms").onclick = fetchRooms
document.getElementById("createClient").onclick = createBrowserClient

fetchRooms()
setInterval(fetchRooms, 5000)

log("Admin UI loaded")

// Admin actions
async function adminRoomView(roomId) {
    // Old view popup is unused; keep for compatibility
    try {
        const res = await fetch(`${SERVER_HTTP}/api/rooms/${roomId}`)
        if (!res.ok) throw new Error(`${res.status}`)
        const json = await res.json()
        const list =
            (json.clients || []).map((c) => c.id).join("\n") || "<empty>"
        alert(`Room ${roomId}\nclients:\n${list}`)
    } catch (e) {
        alert(`Failed to load room: ${e}`)
    }
}

async function adminRoomKick(roomId, clientId) {
    try {
        const res = await fetch(
            `${SERVER_HTTP}/api/rooms/${roomId}/kick/${clientId}`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
            }
        )
        if (!res.ok) {
            const t = await res.text()
            throw new Error(`${res.status} ${t}`)
        }
        log(`Kicked ${clientId} from room ${roomId}`)
        // refresh client list and rooms table
        await fetchRoomClients(roomId)
        await fetchRooms()
    } catch (e) {
        alert(`Kick failed: ${e}`)
    }
}

async function adminRoomSetMax(roomId, maxClients) {
    try {
        const res = await fetch(`${SERVER_HTTP}/api/rooms/${roomId}/slots`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ maxClients }),
        })
        if (!res.ok) {
            const t = await res.text()
            throw new Error(`${res.status} ${t}`)
        }
        log(`Set room ${roomId} max to ${maxClients}`)
    } catch (e) {
        alert(`Set max failed: ${e}`)
    }
}

async function adminRoomSetTick(roomId, tickRateHz) {
    try {
        const res = await fetch(`${SERVER_HTTP}/api/rooms/${roomId}/tick`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tickRateHz }),
        })
        if (!res.ok) {
            const t = await res.text()
            throw new Error(`${res.status} ${t}`)
        }
        log(`Set room ${roomId} tick to ${tickRateHz} Hz`)
    } catch (e) {
        alert(`Set tick failed: ${e}`)
    }
}

// Toggle the room details row and fetch clients when opening
function toggleRoomDetails(roomId) {
    const container = document.getElementById(`room-clients-${roomId}`)
    if (!container) return
    const btn = document.querySelector(
        `button.btn-room-view[data-room="${roomId}"]`
    )
    if (container.classList.contains("hidden")) {
        container.classList.remove("hidden")
        container.classList.add("block")
        fetchRoomClients(roomId)
        if (btn) btn.textContent = "▾"
    } else {
        container.classList.add("hidden")
        container.classList.remove("block")
        if (btn) btn.textContent = "▸"
    }
}

// Fetch clients for a room and render the per-client Kick buttons
async function fetchRoomClients(roomId) {
    try {
        const res = await fetch(`${SERVER_HTTP}/api/rooms/${roomId}`)
        if (!res.ok) throw new Error(`${res.status}`)
        const json = await res.json()
        const container = document.querySelector(
            `#room-clients-${roomId} .clients-container`
        )
        if (!container) return
        const clients = json.clients || []
        if (clients.length === 0) {
            container.innerHTML = `<div class="opacity-70">(no clients)</div>`
            return
        }
        container.innerHTML = ""
        clients.forEach((c) => {
            const item = document.createElement("div")
            item.className =
                "client-item flex justify-between py-1.5 border-b border-dashed border-gray-600"
            item.innerHTML = `
                <div class="flex-1">${c.id}</div>
                <div class="ml-2.5"><button data-client="${c.id}" class="btn-kick bg-red-800 text-white border-none px-2 py-1 cursor-pointer">Kick</button></div>
            `
            const btn = item.querySelector(".btn-kick")
            btn.addEventListener("click", async () => {
                if (!confirm(`Kick client ${c.id}?`)) return
                await adminRoomKick(roomId, c.id)
            })
            container.appendChild(item)
        })
    } catch (e) {
        alert(`Failed to load room clients: ${e}`)
    }
}
