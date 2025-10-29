public enum PacketID
{
    UNKNOWN = 0,
    ClientID = 7,
    TickRate = 8,
    Transport = 9, // Websocket [0] ou WebRTC [1]

    InstantiateRemoteObject = 11,
    DeleteRemoteObject = 12,
    RegisterObjectID = 15,
    ObjectInstance = 16,
    ObjectActive = 17,

    ObjectData = 18, // Recebe update normal do objeto
    ObjectProps = 19, // Recebe Propriedades extras do objeto, que nao acontecem no update

    ChatMessage = 21,
    AudioData = 22,
} 