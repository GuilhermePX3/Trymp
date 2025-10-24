
using System;
using System.Collections.Generic;
using UnityEngine;

public class Packet : MonoBehaviour
{
    public List<byte> data = new List<byte>();
    public byte[] bytes { get { return data.ToArray(); } }
    public int length { get { return data.Count; } }

    public int position = 0;

    public Packet(byte[] initialData = null)
    {
        if (initialData != null)
            data = new List<byte>(initialData);

        position = 0;
    }

    public void clear()
    {
        data.Clear();
        position = 0;
    }

    public void writeColor(Color value)
    {
        writeFloat(value.r);
        writeFloat(value.g);
        writeFloat(value.b);
        writeFloat(value.a);
    }

    public void writePacketId(PacketID value)
    {
        writeByte((byte)value);
    }

    public void writeByte(byte value)
    {
        data.Add(value);

        if (position > data.Count)
            data.AddRange(new byte[position - data.Count]);

    }

    public void writeBytes(byte[] bytes)
    {
        data.AddRange(bytes);

        if (position > data.Count)
            data.AddRange(new byte[position - data.Count]);
    }

    public void writeInt16(Int16 value)
    {
        byte[] bytes = System.BitConverter.GetBytes(value);
        writeBytes(bytes);
    }

    public void writeInt(int value)
    {
        byte[] bytes = System.BitConverter.GetBytes(value);
        writeBytes(bytes);
    }

    public void writeFloat(float value)
    {
        byte[] bytes = System.BitConverter.GetBytes(value);
        writeBytes(bytes);
    }

    public void writeString(string str)
    {
        byte[] strBytes = System.Text.Encoding.UTF8.GetBytes(str);
        Int16 length = (Int16)strBytes.Length;
        writeInt16(length);
        writeBytes(strBytes);
    }

    public void writeVector3(Vector3 vec)
    {
        writeFloat(vec.x);
        writeFloat(vec.y);
        writeFloat(vec.z);
    }

    public void writeQuaternion(Quaternion rot)
    {
        writeFloat(rot.eulerAngles.x);
        writeFloat(rot.eulerAngles.y);
        writeFloat(rot.eulerAngles.z);
    }

    //string -> length (int16) + bytes
    //float -> 4 bytes, max value: 3.40282347E+38
    //int32 -> 4 bytes, max value: 2,147,483,647
    //int16 -> 2 bytes, max value: 32,767 -> range [-32,768, 32,767]
    //int8 -> 1 byte, max value: 127 -> range [-128, 127]

    public Color readColor()
    {
        float r = readFloat();
        float g = readFloat();
        float b = readFloat();
        float a = readFloat();
        return new Color(r, g, b, a);
    }

    public PacketID readPacketId()
    {
        return (PacketID)readByte();
    }

    public byte readByte()
    {
        if (position >= data.Count)
        {
            Debug.LogWarning($"Packet.readByte: posição {position} >= tamanho {data.Count}. Retornando 0.");
            return 0;
        }
        byte value = data[position];
        position += 1;
        return value;
    }

    public Int16 readInt16()
    {
        if (position + 2 > data.Count)
        {
            Debug.LogWarning($"Packet.readInt16: não há bytes suficientes em {position}. Retornando 0.");
            return 0;
        }
        Int16 value = System.BitConverter.ToInt16(data.ToArray(), position);
        position += 2;
        return value;
    }

    public int readInt()
    {
        if (position + 4 > data.Count)
        {
            Debug.LogWarning($"Packet.readInt: não há bytes suficientes em {position}. Retornando 0.");
            return 0;
        }
        int value = System.BitConverter.ToInt32(data.ToArray(), position);
        position += 4;
        return value;
    }

    public float readFloat()
    {
        if (position + 4 > data.Count)
        {
            Debug.LogWarning($"Packet.readFloat: não há bytes suficientes em {position}. Retornando 0f.");
            return 0f;
        }
        float value = System.BitConverter.ToSingle(data.ToArray(), position);
        position += 4;
        return value;
    }

    public string readString()
    {
        Int16 length = readInt16();
        if (length < 0)
        {
            Debug.LogWarning($"Packet.readString: tamanho negativo {length}. Retornando string vazia.");
            return string.Empty;
        }
        if (position + length > data.Count)
        {
            Debug.LogWarning($"Packet.readString: não há bytes suficientes. pos={position}, len={length}, size={data.Count}. Retornando string vazia.");
            return string.Empty;
        }
        byte[] strBytes = data.GetRange(position, length).ToArray();
        var str = System.Text.Encoding.UTF8.GetString(strBytes);
        position += length;
        return str;
    }

    public Vector3 readVector3()
    {
        float x = readFloat();
        float y = readFloat();
        float z = readFloat();
        var vec = new Vector3(x, y, z);
        return vec;
    }

    public Quaternion readQuaternion()
    {
        float x = readFloat();
        float y = readFloat();
        float z = readFloat();
        return Quaternion.Euler(x, y, z);
    }
}