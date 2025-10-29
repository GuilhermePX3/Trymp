export enum PacketID {
    UNKNOWN = 0,
    //Update Packets - Sem enfileirar
    ClientID = 7,
    TickRate = 8,
    Transport = 9, // Websocket ou WebRTC

    InstantiateRemoteObject = 11,
    DeleteRemoteObject = 12,
    RegisterObjectID = 15,
    ObjectInstance = 16,
    ObjectActive = 17,

    ObjectData = 18, // Recebe update normal do objeto
    ObjectProps = 19, // Recebe Propriedades extras do objeto, que nao acontecem no update

    // Server/Room configuration

    //Communication Packets
    ChatMessage = 21,
    AudioData = 22,
}

export interface Vector3 {
    x: number
    y: number
    z: number
}

export class Packet {
    private data: number[] = []
    public position: number = 0

    constructor(initialData?: Uint8Array | number[]) {
        if (initialData) {
            this.data = Array.from(initialData)
        }

        this.position = 0
    }

    jump(pos: number) {
        this.position += pos
    }

    public get bytes(): Uint8Array {
        return new Uint8Array(this.data)
    }

    public get length(): number {
        return this.data.length
    }

    public clear(): void {
        this.data = []
        this.position = 0
    }

    // Write methods
    public writePacketId(value: PacketID): void {
        this.writeByte(value as number)
    }

    public writeByte(value: number): void {
        this.data.push(value & 0xff)

        if (this.position > this.data.length) {
            const padding = new Array(this.position - this.data.length).fill(0)
            this.data.push(...padding)
        }
    }

    public writeBytes(bytes: Uint8Array | number[]): void {
        this.data.push(...Array.from(bytes))

        if (this.position > this.data.length) {
            const padding = new Array(this.position - this.data.length).fill(0)
            this.data.push(...padding)
        }
    }

    public writeInt16(value: number): void {
        const buffer = new ArrayBuffer(2)
        const view = new DataView(buffer)
        view.setInt16(0, value, true) // little endian
        const bytes = new Uint8Array(buffer)
        this.writeBytes(bytes)
    }

    public writeInt(value: number): void {
        const buffer = new ArrayBuffer(4)
        const view = new DataView(buffer)
        view.setInt32(0, value, true) // little endian
        const bytes = new Uint8Array(buffer)
        this.writeBytes(bytes)
    }

    public writeFloat(value: number): void {
        const buffer = new ArrayBuffer(4)
        const view = new DataView(buffer)
        view.setFloat32(0, value, true) // little endian
        const bytes = new Uint8Array(buffer)
        this.writeBytes(bytes)
    }

    public writeString(str: string): void {
        const encoder = new TextEncoder()
        const strBytes = encoder.encode(str)
        const length = strBytes.length
        this.writeInt16(length)
        this.writeBytes(strBytes)
    }

    public writeVector3(vec: Vector3): void {
        this.writeFloat(vec.x)
        this.writeFloat(vec.y)
        this.writeFloat(vec.z)
    }

    public readPacketId(): PacketID {
        return this.readByte() as PacketID
    }

    // Read methods
    public readByte(): number {
        if (this.position >= this.data.length) {
            throw new Error("Cannot read byte: position exceeds data length")
        }
        const value = this.data[this.position]
        this.position += 1
        return value
    }

    public readInt16(): number {
        if (this.position + 2 > this.data.length) {
            throw new Error("Cannot read Int16: not enough data")
        }
        const buffer = new ArrayBuffer(2)
        const view = new DataView(buffer)
        const bytes = new Uint8Array(buffer)

        bytes[0] = this.data[this.position]
        bytes[1] = this.data[this.position + 1]

        this.position += 2
        return view.getInt16(0, true) // little endian
    }

    public readInt(): number {
        if (this.position + 4 > this.data.length) {
            throw new Error("Cannot read Int32: not enough data")
        }
        const buffer = new ArrayBuffer(4)
        const view = new DataView(buffer)
        const bytes = new Uint8Array(buffer)

        for (let i = 0; i < 4; i++) {
            bytes[i] = this.data[this.position + i]
        }

        this.position += 4
        return view.getInt32(0, true) // little endian
    }

    public readFloat(): number {
        if (this.position + 4 > this.data.length) {
            throw new Error("Cannot read Float: not enough data")
        }
        const buffer = new ArrayBuffer(4)
        const view = new DataView(buffer)
        const bytes = new Uint8Array(buffer)

        for (let i = 0; i < 4; i++) {
            bytes[i] = this.data[this.position + i]
        }

        this.position += 4
        return view.getFloat32(0, true) // little endian
    }

    public readString(): string {
        const length = this.readInt16()
        if (this.position + length > this.data.length) {
            throw new Error("Cannot read String: not enough data")
        }

        const strBytes = this.data.slice(this.position, this.position + length)
        const decoder = new TextDecoder("utf-8")
        const str = decoder.decode(new Uint8Array(strBytes))
        this.position += length
        return str
    }

    public readVector3(): Vector3 {
        const x = this.readFloat()
        const y = this.readFloat()
        const z = this.readFloat()
        return { x, y, z }
    }
}
