"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Packet = exports.PacketID = void 0;
var PacketID;
(function (PacketID) {
    PacketID[PacketID["UNKNOWN"] = 0] = "UNKNOWN";
    //Update Packets - Sem enfileirar
    PacketID[PacketID["ClientID"] = 10] = "ClientID";
    PacketID[PacketID["InstantiateRemoteObject"] = 11] = "InstantiateRemoteObject";
    PacketID[PacketID["DeleteRemoteObject"] = 12] = "DeleteRemoteObject";
    PacketID[PacketID["RegisterObjectID"] = 15] = "RegisterObjectID";
    PacketID[PacketID["ObjectInstance"] = 16] = "ObjectInstance";
    PacketID[PacketID["ObjectActive"] = 17] = "ObjectActive";
    PacketID[PacketID["ObjectData"] = 18] = "ObjectData";
    PacketID[PacketID["ObjectProps"] = 19] = "ObjectProps";
    // Server/Room configuration
    PacketID[PacketID["TickRate"] = 20] = "TickRate";
    //Communication Packets
    PacketID[PacketID["ChatMessage"] = 21] = "ChatMessage";
    PacketID[PacketID["AudioData"] = 22] = "AudioData";
})(PacketID || (exports.PacketID = PacketID = {}));
class Packet {
    constructor(initialData) {
        this.data = [];
        this.position = 0;
        if (initialData) {
            this.data = Array.from(initialData);
        }
        this.position = 0;
    }
    jump(pos) {
        this.position += pos;
    }
    get bytes() {
        return new Uint8Array(this.data);
    }
    get length() {
        return this.data.length;
    }
    clear() {
        this.data = [];
        this.position = 0;
    }
    // Write methods
    writePacketId(value) {
        this.writeByte(value);
    }
    writeByte(value) {
        this.data.push(value & 0xff);
        if (this.position > this.data.length) {
            const padding = new Array(this.position - this.data.length).fill(0);
            this.data.push(...padding);
        }
    }
    writeBytes(bytes) {
        this.data.push(...Array.from(bytes));
        if (this.position > this.data.length) {
            const padding = new Array(this.position - this.data.length).fill(0);
            this.data.push(...padding);
        }
    }
    writeInt16(value) {
        const buffer = new ArrayBuffer(2);
        const view = new DataView(buffer);
        view.setInt16(0, value, true); // little endian
        const bytes = new Uint8Array(buffer);
        this.writeBytes(bytes);
    }
    writeInt(value) {
        const buffer = new ArrayBuffer(4);
        const view = new DataView(buffer);
        view.setInt32(0, value, true); // little endian
        const bytes = new Uint8Array(buffer);
        this.writeBytes(bytes);
    }
    writeFloat(value) {
        const buffer = new ArrayBuffer(4);
        const view = new DataView(buffer);
        view.setFloat32(0, value, true); // little endian
        const bytes = new Uint8Array(buffer);
        this.writeBytes(bytes);
    }
    writeString(str) {
        const encoder = new TextEncoder();
        const strBytes = encoder.encode(str);
        const length = strBytes.length;
        this.writeInt16(length);
        this.writeBytes(strBytes);
    }
    writeVector3(vec) {
        this.writeFloat(vec.x);
        this.writeFloat(vec.y);
        this.writeFloat(vec.z);
    }
    readPacketId() {
        return this.readByte();
    }
    // Read methods
    readByte() {
        if (this.position >= this.data.length) {
            throw new Error("Cannot read byte: position exceeds data length");
        }
        const value = this.data[this.position];
        this.position += 1;
        return value;
    }
    readInt16() {
        if (this.position + 2 > this.data.length) {
            throw new Error("Cannot read Int16: not enough data");
        }
        const buffer = new ArrayBuffer(2);
        const view = new DataView(buffer);
        const bytes = new Uint8Array(buffer);
        bytes[0] = this.data[this.position];
        bytes[1] = this.data[this.position + 1];
        this.position += 2;
        return view.getInt16(0, true); // little endian
    }
    readInt() {
        if (this.position + 4 > this.data.length) {
            throw new Error("Cannot read Int32: not enough data");
        }
        const buffer = new ArrayBuffer(4);
        const view = new DataView(buffer);
        const bytes = new Uint8Array(buffer);
        for (let i = 0; i < 4; i++) {
            bytes[i] = this.data[this.position + i];
        }
        this.position += 4;
        return view.getInt32(0, true); // little endian
    }
    readFloat() {
        if (this.position + 4 > this.data.length) {
            throw new Error("Cannot read Float: not enough data");
        }
        const buffer = new ArrayBuffer(4);
        const view = new DataView(buffer);
        const bytes = new Uint8Array(buffer);
        for (let i = 0; i < 4; i++) {
            bytes[i] = this.data[this.position + i];
        }
        this.position += 4;
        return view.getFloat32(0, true); // little endian
    }
    readString() {
        const length = this.readInt16();
        if (this.position + length > this.data.length) {
            throw new Error("Cannot read String: not enough data");
        }
        const strBytes = this.data.slice(this.position, this.position + length);
        const decoder = new TextDecoder("utf-8");
        const str = decoder.decode(new Uint8Array(strBytes));
        this.position += length;
        return str;
    }
    readVector3() {
        const x = this.readFloat();
        const y = this.readFloat();
        const z = this.readFloat();
        return { x, y, z };
    }
}
exports.Packet = Packet;
