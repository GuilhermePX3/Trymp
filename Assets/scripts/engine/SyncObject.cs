using UnityEngine;
using System.Collections;
using System.Collections.Generic;
using System;

// Esta classe servirá de base para todos os objetos que precisam ser sincronizados pela rede
public abstract class SyncObject : MonoBehaviour
{
    // Sinaliza que um objeto está sendo instanciado remotamente e não deve auto-registrar
    public string id;
    public short prefabIndex = -1;
    public bool isLocal = false;

    public Queue<Action> realtimeQueue = new Queue<Action>();
    public Queue<Action> propsQueue = new Queue<Action>();

    public void OnEnable()
    {
        if (canSend)
        {
            var data = new Packet();
            data.writePacketId(PacketID.ObjectActive);
            data.writeString(id);
            data.writeByte(1); // Ativo
            ServerClient.instance.emit(data);
        }
    }

    public void OnDisable()
    {
        if (canSend)
        {
            var data = new Packet();
            data.writePacketId(PacketID.ObjectActive);
            data.writeString(id);
            data.writeByte(0); // Inativo
            ServerClient.instance.emit(data);
        }
    }

    public void LateUpdate()
    {
        // Processa pacotes recebidos
        while (realtimeQueue.Count > 0)
        {
            var enqueuedAction = realtimeQueue.Dequeue();
            enqueuedAction?.Invoke();
        }

        while (propsQueue.Count > 0)
        {
            var enqueuedAction = propsQueue.Dequeue();
            enqueuedAction?.Invoke();
        }
    }

    public bool canSend
    {
        get
        {
            return isLocal && ServerClient.instance != null && ServerClient.instance.isConnected && id != "";
        }
    }


    public IEnumerator initialize()
    {
        if (isLocal)
        {

            // Aguarda até que o servidor esteja pronto
            yield return new WaitUntil(() => ServerClient.instance != null);
            yield return new WaitUntil(() => ServerClient.instance.isConnected);
            yield return new WaitForSeconds(1f);

            var sender = new Packet();
            var instanceID = GetInstanceID();

            ServerClient.instance.localObjects.Add(instanceID, this);

            sender.writePacketId(PacketID.RegisterObjectID);
            sender.writeInt(instanceID);
            sender.writeInt16(prefabIndex);

            ServerClient.instance.emit(sender);

            sender.clear();
        }
    }

    void Awake()
    {
        if (isLocal)
        {
            StartCoroutine(initialize());
        }
    }

    public void processReceive(Packet packet)
    {
        realtimeQueue.Enqueue(() => onReceive(packet));
    }

    public void processProps(Packet packet)
    {
        propsQueue.Enqueue(() => onProps(packet));
    }

    private void processSend()
    {
        if (!canSend)
            return;

        var sender = new Packet();
        sender.writePacketId(PacketID.ObjectData);
        sender.writeString(id);
        beforeSend(sender);
        // Aqui o sistema de rede enviaria o packet 'sender' para o servidor, e depois clientes
        ServerClient.instance.emit(sender);
    }

    public virtual void sendProps(byte propType, Action<Packet> action){
        if (!canSend)
            return;

        var sender = new Packet();
        sender.writePacketId(PacketID.ObjectProps);
        sender.writeString(id);
        sender.writeByte(propType);

        action(sender);
        // Aqui o sistema de rede enviaria o packet 'sender' para o servidor, e depois clientes
        ServerClient.instance.emit(sender);
    }

    public void SyncUpdate()
    {
        if (!isLocal)
            return;

        // Subscribe to server tick to send ObjectData aligned to room tick rate
        if (ServerClient.instance != null)
        {
            ServerClient.instance.OnTick += processSend;
        }
        else
        {
            // Fallback: wait for instance and then subscribe
            StartCoroutine(WaitAndSubscribeTick());
        }
    }

    private IEnumerator WaitAndSubscribeTick()
    {
        yield return new WaitUntil(() => ServerClient.instance != null);
        ServerClient.instance.OnTick += processSend;
    }

    void OnDestroy()
    {
        if (ServerClient.instance != null)
        {
            ServerClient.instance.OnTick -= processSend;
        }
    }

    public void destroySyncObject()
    {
        realtimeQueue.Enqueue(() =>
        {
            if (!isLocal)
            {
                propsQueue.Enqueue(() => Destroy(gameObject));
            }
            else
            {
                propsQueue.Enqueue(() =>
                {
                    id = "";
                    StartCoroutine(initialize());
                });
            }
        });
    }

    protected abstract void beforeSend(Packet packet);
    protected abstract void onReceive(Packet packet);
    protected abstract void onProps(Packet packet);
}