public enum PacketID
{
    UNKNOWN = 0,
    //Update Packets - Sem enfileirar
    ClientID = 10,
    InstantiateRemoteObject = 11,
    DeleteRemoteObject = 12,
     RegisterObjectID = 15,
    ObjectInstance = 16,
    ObjectActive = 17,

    ObjectData = 18, // Recebe update normal do objeto
    ObjectProps = 19, // Recebe Propriedades extras do objeto, que nao acontecem no update

    // Server/Room configuration
    TickRate = 20,



    //Communication Packets
    ChatMessage = 21,
    AudioData = 22
} 