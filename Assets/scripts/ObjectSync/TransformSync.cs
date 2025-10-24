using TMPro;
using UnityEngine;



public class TransformSync : SyncObject
{

    public enum TSProps
    {
        color = 1,
        size = 2
    }

    public Renderer renderer;
    public Vector3 serverPosition;
    public Quaternion serverRotation;
    public Color serverColor;

    public TextMeshPro idDebug;

    public void Start()
    {
        SyncUpdate();
    }

    public void Update()
    {
        try
        {
            idDebug.color = isLocal ? Color.green : Color.red;
            idDebug.text = "ID: " + id;
        }
        catch (System.Exception)
        {
            // Ignora erros durante a atualização de sincronização
        }

        //Local Input, to move X and Z
        if (isLocal)
        {
            float moveX = Input.GetAxis("Horizontal") * 5f * Time.deltaTime;
            float moveZ = Input.GetAxis("Vertical") * 5f * Time.deltaTime;

            transform.Translate(new Vector3(moveX, moveZ, 0));

            if (Input.GetKeyDown(KeyCode.R))
            {
                var color = new Color(Random.value, Random.value, Random.value);
                renderer.material.color = color;

                sendProps((byte)TSProps.color, (pc) =>
                {
                    pc.writeColor(color);
                });
            }
            
            if (Input.GetKeyDown(KeyCode.T))
            {
                float newSize = Random.Range(0.5f, 2f);
                transform.localScale = new Vector3(newSize, newSize, newSize);

                sendProps((byte)TSProps.size, (pc) =>
                {
                    pc.writeFloat(newSize);
                });
            }
        }
    }

    protected override void beforeSend(Packet packet)
    {
        // Envia posição
        packet.writeVector3(transform.position);
        // Envia rotação
        packet.writeQuaternion(transform.rotation);
    }

    protected override void onReceive(Packet packet)
    {
        // Este caminho pode não ser chamado para ObjectData quando tratamos de forma efêmera no ServerClient
        serverPosition = packet.readVector3();
        serverRotation = packet.readQuaternion();

        if (isLocal) return;

        transform.position = serverPosition;
        transform.rotation = serverRotation;
    }

    protected override void onProps(Packet packet)
    {
        TSProps prop = (TSProps)packet.readByte();
        switch (prop)
        {
            case TSProps.color:
                serverColor = packet.readColor();                
                renderer.material.color = serverColor;
                break;
            case TSProps.size:
                float newSize = packet.readFloat();
                transform.localScale = new Vector3(newSize, newSize, newSize);
                break;
        }
    }

    void OnDrawGizmosSelected()
    {
        Gizmos.color = Color.green;
        Gizmos.DrawWireSphere(transform.position, gameObject.transform.localScale.magnitude / 2);

        Gizmos.color = Color.blue;
        Gizmos.DrawWireSphere(serverPosition, gameObject.transform.localScale.magnitude / 2);
    }
}