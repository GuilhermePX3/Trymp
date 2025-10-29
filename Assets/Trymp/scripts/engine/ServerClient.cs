using UnityEditor;
using System;
using WebSocketSharp;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SocialPlatforms;


struct ForegroundP
{
    public PacketID id;
    public Packet packet;
}

public enum TransportType : byte
{
    WebSocket = 0,
    WebRTC = 1
}

public class ServerClient : MonoBehaviour
{
    public string serverUrl = "ws://localhost:8080";

    public static ServerClient instance = null;
    public string clientId = "";
    private WebSocket ws = null;
    public ServerObjectPrefabs serverObjectPrefabs;

    public Dictionary<int, SyncObject> localObjects = new Dictionary<int, SyncObject>();
    public Dictionary<string, SyncObject> syncedObjects = new Dictionary<string, SyncObject>();
    private Queue<ForegroundP> foregroundQueue = new Queue<ForegroundP>();
    private Queue<Packet> packetQueue = new Queue<Packet>();

    // Tick scheduling from server
    public event Action OnTick;
    public float sendRateHz = 10f; // send rate for each local object
    public TransportType Transport = TransportType.WebSocket; // 0 = WebSocket, 1 = WebRTC
    private float nextTickTime = 0f;


    public bool isConnected = false;


    void Start()
    {
        instance = this;
        initialize(serverUrl);
        StartCoroutine(ServerLoop());
    }

    public void initialize(string url)
    {
        ws = new WebSocket(url);
        ws.OnMessage += (sender, e) =>
        {
            if (e.RawData != null && e.RawData.Length > 0)
            {
                ProcessReceivedData(e.RawData);
            }
        };
        ws.OnOpen += (sender, e) =>
        {
            isConnected = true;
            // initialize next tick
            nextTickTime = Time.time + Mathf.Max(0.001f, 1f / Mathf.Max(1f, sendRateHz));
            // Envia imediatamente quaisquer pacotes enfileirados após a conexão
            while (packetQueue.Count > 0)
            {
                Packet queuedPacket = packetQueue.Dequeue();
                ws.Send(queuedPacket.bytes);
            }
        };

        ws.OnClose += (sender, e) =>
        {
            isConnected = false;
            clientId = "";

            

            foreach (var obj in syncedObjects.Values)
            {
                obj.destroySyncObject();
            }
        };

        instance = this;
        ws.Connect();
    }

   

    public void emit(Packet packet)
    {
        if (ws != null && ws.IsAlive)
        {
            ws.Send(packet.bytes);
        }
        else
        {
            packetQueue.Enqueue(packet);
        }
    }


    System.Collections.IEnumerator ServerLoop()
    {
        while (true)
        {
            yield return new WaitForSeconds(1f / sendRateHz);
            foreach (var obj in syncedObjects.Values)
            {
                obj.processSend();
            }
        }
    }

    public void Update()
    {

        while (packetQueue.Count > 0)
        {
            Packet queuedPacket = packetQueue.Dequeue();
            ws.Send(queuedPacket.bytes);
        }

        // Processa a fila de instanciação
        while (foregroundQueue.Count > 0)
        {
            ForegroundP packet = foregroundQueue.Dequeue();
            handleForeground(packet);
        }

        // Tick loop aligned to server tickRate
        float interval = 1f / Mathf.Max(1f, sendRateHz);
        while (Time.time >= nextTickTime)
        {
            nextTickTime += interval;
            try { OnTick?.Invoke(); }
            catch (Exception ex) { Debug.LogError($"Tick handler error: {ex.Message}"); }
        }
    }

    private void handleForeground(ForegroundP foregroundP)
    {
        PacketID packetId = foregroundP.id;
        Packet packet = foregroundP.packet;

        switch (packetId)
        {
            default:
                Debug.LogError("Unhandled PacketID in handleForeground: " + packetId);
                break;

            case PacketID.RegisterObjectID:
                {
                    Debug.Log("Processing RegisterObjectID packet");
                    int instanceID = packet.readInt();

                    if (localObjects.ContainsKey(instanceID))
                    {
                        localObjects[instanceID].id = packet.readString();
                        syncedObjects[localObjects[instanceID].id] = localObjects[instanceID];

                        // Agora deve enviar o InstantiateRemoteObject para os outros clientes
                        var sender = new Packet();
                        sender.writePacketId(PacketID.InstantiateRemoteObject);
                        sender.writeInt16(localObjects[instanceID].prefabIndex);
                        sender.writeString(localObjects[instanceID].id);
                        emit(sender);
                    }
                    break;
                }

            case PacketID.InstantiateRemoteObject:
                {
                    int prefabId = packet.readInt16();
                    string remoteId = packet.readString();

                    // Evita instanciar duas vezes o mesmo objeto
                    if (syncedObjects.ContainsKey(remoteId))
                    {
                        Debug.LogWarning($"Objeto remoto {remoteId} já existente. Ignorando InstantiateRemoteObject.");
                        break;
                    }

                    // Valida índice de prefab
                    if (prefabId < 0 || prefabId >= serverObjectPrefabs.serverPrefabs.Length)
                    {
                        Debug.LogError($"PrefabId inválido {prefabId}. Tamanho: {serverObjectPrefabs.serverPrefabs.Length}");
                        break;
                    }

                    Debug.Log($"Servidor recebeu InstantiateRemoteObject packet. PID = {prefabId}, RID = {remoteId}");

                    var prefab = serverObjectPrefabs.serverPrefabs[prefabId];
                    if (prefab == null)
                    {
                        Debug.LogError($"Prefab na posição {prefabId} é nulo no ServerObjectPrefabs.");
                        break;
                    }
                    // Evita auto-registro de objetos remotos (suprime Awake->initialize)
                    prefab.isLocal = false;

                    SyncObject syncObject = Instantiate(prefab, Vector3.zero, Quaternion.identity);

                    syncObject.id = remoteId;
                    syncObject.isLocal = false;

                    syncedObjects.Add(remoteId, syncObject);
                    break;
                }

            case PacketID.ObjectActive:
                {
                    Debug.Log("Processing ObjectActive packet");
                    string objectID = packet.readString();
                    byte active = packet.readByte();

                    if (syncedObjects.ContainsKey(objectID))
                    {
                        var obj = syncedObjects[objectID];
                        if (!obj.isLocal)
                        {
                            obj.gameObject.SetActive(active != 0);
                        }
                    }
                    break;
                }

            case PacketID.ObjectProps:
                {
                    Debug.Log("Processing ObjectProps packet");
                    string objectID = packet.readString();
                    if (syncedObjects.ContainsKey(objectID))
                    {
                        var obj = syncedObjects[objectID];
                        // Enfileira processamento de propriedades
                        obj.processProps(packet);
                    }
                    else
                    {
                        Debug.LogWarning("Received props for unknown object ID: " + objectID);
                    }
                    break;
                }

            case PacketID.TickRate:
                {
                    Debug.Log("Processing TickRate packet");
                    float rate = packet.readFloat();
                    sendRateHz = Mathf.Clamp(rate, 1f, 240f);
                    nextTickTime = Time.time + Mathf.Max(0.001f, 1f / sendRateHz);
                    break;
                }
        }
    }

    private void ProcessReceivedData(byte[] data)
    {
        try
        {
            Debug.Log("Received data: " + data.Length + " bytes");

            Packet packet = new Packet(data);
            var packetId = packet.readPacketId();

            switch (packetId)
            {
                default:
                    foregroundQueue.Enqueue(new ForegroundP { id = packetId, packet = packet });
                    break;
                case PacketID.ClientID:
                    {
                        //Não precisa ser em fila / Background
                        clientId = packet.readString();
                        sendRateHz = packet.readByte(); //
                        Transport = (TransportType)packet.readByte();
                    }

                    break;
                case PacketID.DeleteRemoteObject:
                    {
                        // Handle delete remote object if needed
                        string objectID = packet.readString();

                        if (syncedObjects.ContainsKey(objectID))
                        {
                            syncedObjects[objectID].destroySyncObject(); //Lida com a destruição em uma fila interna
                            syncedObjects.Remove(objectID);
                        }
                    }
                    break;
                case PacketID.ObjectData:
                    {
                        //O SyncObject lida com uma fila internamente
                        Debug.Log("Processing ObjectData packet");
                        string objectID = packet.readString();
                        if (syncedObjects.ContainsKey(objectID))
                        {
                            var obj = syncedObjects[objectID];
                            //is local deve ser tratado localmente no SyncObject
                            obj.processReceive(packet);
                        }
                        else
                        {
                            Debug.LogWarning("Received data for unknown object ID: " + objectID);
                        }
                    }
                    break;
            }
        }
        catch (System.Exception ex)
        {
            Debug.LogError($"Erro ao processar pacote: {ex.Message}\n{ex.StackTrace}");
        }
    }

#if UNITY_EDITOR
    //Quando o editor parar de rodar, força desconexão do socket
    void OnApplicationQuit()
    {
        if (ws != null)
        {
            ws.Close();
            ws = null;
        }
    }
#endif
}


#if UNITY_EDITOR

[CustomEditor(typeof(ServerClient))]
public class ServerClientEditor : Editor
{
    public override void OnInspectorGUI()
    {
        DrawDefaultInspector();

        ServerClient serverClient = (ServerClient)target;

        EditorGUILayout.Space();
        EditorGUILayout.LabelField("Local Objects", EditorStyles.boldLabel);

        foreach (var obj in serverClient.localObjects)
        {
            EditorGUILayout.BeginHorizontal();
            EditorGUILayout.LabelField($"Instance ID: {obj.Key}", GUILayout.Width(150));
            EditorGUILayout.LabelField($"Object ID: {obj.Value.id}");
            EditorGUILayout.EndHorizontal();
        }


        EditorGUILayout.Space();
        EditorGUILayout.LabelField("Server Objects", EditorStyles.boldLabel);

        foreach (var obj in serverClient.syncedObjects)
        {
            EditorGUILayout.BeginHorizontal();
            EditorGUILayout.LabelField($"Instance ID: {obj.Key}", GUILayout.Width(150));
            EditorGUILayout.LabelField($"Object ID: {obj.Value.id}");
            EditorGUILayout.EndHorizontal();
        }


        // Assuming you have a way to fetch server objects, you can display them here.
        // For now, this is left as a placeholder for server-side object data.


    }
}
#endif
