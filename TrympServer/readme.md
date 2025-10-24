# Visão Geral

**Transporte:** WebSocket (Unity com WebSocketSharp; backend com ws).

**Identificação de objetos:** cada objeto sincronizável tem um id remoto (string) gerado no servidor; no cliente local ele nasce como "local" e recebe o id remoto após registro.

**Sincronização:** envio periódico de estados (TransformSync) do dono do objeto; o servidor somente relaya para os demais e armazena o último snapshot para novos clientes.

**Instanciação/remoção:** o cliente dono anuncia a criação de objetos; o servidor difunde para os demais. Ao desconectar, o servidor difunde deleção dos objetos daquele cliente.

## Contrato de Pacotes

### PacketID

-   **ClientID (10):** identificação do cliente.
-   **RegisterObjectID (11):** mapeia instanceID (Unity) → remoteID (servidor).
-   **ObjectData (14):** estado incremental de um objeto (por id remoto).
-   **InstantiateRemoteObject (15):** instanciar prefab remoto com id remoto.
-   **DeleteRemoteObject (16):** destruir objeto remoto por id.
-   **ChatMessage (21), AudioData (22):** reservados (não implementados nos scripts).

### Serialização (cliente e servidor compatíveis)

-   `byte`, `int16`, `int32`, `float` (little endian).
-   `string`: Int16 de tamanho + bytes UTF-8.
-   `Vector3`: 3 floats.
-   `Quaternion`: cliente envia/recebe como Euler (3 floats).

## Lado Unity (Cliente)

### Packet.cs

Serializador binário. Leitura/escrita de tipos primitivos, Vector3 e Quaternion (Euler).

### PacketID.cs

Enum dos tipos de pacotes.

### ServerClient.cs

Singleton que gerencia a conexão WebSocket, fila pacotes até conectar, e trata mensagens recebidas.

**Tabelas:**

-   `localObjects`: instanceID (Unity) → SyncObject local (autoridade do cliente).
-   `syncedObjects`: remoteID (servidor) → SyncObject (qualquer, local ou remoto).

**Ao conectar:** troca isConnected e descarrega fila de pacotes pendentes.

**Recepção de pacotes:**

-   **ClientID:** salva clientId.
-   **RegisterObjectID:** para um instanceID local, lê remoteID, atribui ao objeto e adiciona a syncedObjects; em seguida envia InstantiateRemoteObject com (prefabIndex, remoteID) para que os outros clientes instanciem.
-   **InstantiateRemoteObject:** valida prefabId; se não existe ainda, instancia o prefab em cena, marca isLocal=false, registra em syncedObjects.
-   **DeleteRemoteObject:** destrói o objeto remoto e remove de syncedObjects.
-   **ObjectData:** roteia o estado para o objeto por remoteID; ignora se o objeto for local (para evitar eco sobrescrevendo a própria autoridade).

### ServerObjectPrefabs.cs

ScriptableObject com uma lista de prefabs de SyncObject.
Em OnValidate, garante que cada entrada sabe seu índice (prefabIndex) e evita duplicatas.

### SyncObject.cs

Base para objetos sincronizáveis: id (string), prefabIndex (short), isLocal (bool).

-   **canSend:** só envia se isLocal, conectado e com id remoto atribuído.
-   **initialize(local):** para objetos locais, espera conexão; registra o objeto no servidor enviando RegisterObjectID com (instanceID, prefabIndex).
-   **processSend():** monta ObjectData (id + payload) e envia.
-   **SyncUpdate(interval):** agenda envios periódicos via InvokeRepeating.
-   **beforeSend/onReceive:** ganchos para derivadas definirem payload/consumo.

### TransformSync.cs (exemplo de derivada)

-   **Start:** ativa SyncUpdate a cada 250 ms.
-   **Update:** se isLocal, move com entrada do usuário (Horizontal/Vertical) para X/Z.
-   **beforeSend:** escreve position e rotation (Euler).
-   **onReceive:** lê position/rotation e aplica, exceto se isLocal.

### Fluxo para criar e sincronizar um objeto local

1. Objeto nasce com isLocal=true e um prefabIndex (definido em ServerObjectPrefabs).
2. initialize aguarda conexão e envia RegisterObjectID(instanceID, prefabIndex).
3. Servidor responde com RegisterObjectID(instanceID, remoteID).
4. Cliente atribui id=remoteID e envia InstantiateRemoteObject(prefabIndex, remoteID).
5. Demais clientes instanciam esse objeto remoto.
6. Dono envia periodicamente ObjectData(remoteID + estado); servidores retransmitem; clientes não donos aplicam onReceive.

## Lado Node/TypeScript (Backend)

### packet.ts

Espelha a serialização do cliente (mesmo PacketID/formatos).

### client.ts (wrapper de conexão)

-   Envia ClientID(id) ao conectar.
-   Após 500 ms, reenvia ao novo cliente:
    -   Todos os InstantiateRemoteObject já conhecidos (objetos existentes).
    -   O último ObjectData de cada objeto, se houver (para spawn com estado atualizado).

### server.ts

HTTP (Express) + WebSocket (ws). Endpoint GET /: retorna visão de clientes e objetos mantidos.

**Estruturas de estado:**

-   `clients`: conjunto de clientes conectados.
-   `objects`: remoteID → pacote bruto InstantiateRemoteObject (para replay a clientes novos).
-   `objectStates`: remoteID → último pacote bruto ObjectData (para spawn "com estado").

**No "connection":**

-   Cria Client com id único (GenerateUniqueID).
-   Mantém myObjects: conjunto de remoteIDs criados por esse cliente.

**No "message" (switch em PacketID):**

-   **ClientID:** log.
-   **RegisterObjectID:** recebe (instanceID, prefabId), cria remoteID; responde ao cliente com RegisterObjectID(instanceID, remoteID).
-   **InstantiateRemoteObject:** guarda pacote bruto em objects[remoteID], registra em myObjects e difunde para todos os demais clientes.
-   **ObjectData:** atualiza objectStates[remoteID] com o pacote bruto e difunde para os demais.
-   **DeleteRemoteObject:** remove de objects e objectStates e de myObjects; difunde para os demais.

**No "close":**

-   Para cada objeto em myObjects, difunde DeleteRemoteObject e limpa o estado global.
-   Remove o cliente do conjunto.

### GenerateUniqueID

Gera ids numéricos únicos em string.

## Ciclo de Vida de um Cliente e Objetos

### Conexão

1. Cliente Unity conecta; servidor cria Client, envia ClientID.
2. Após breve delay, servidor reenvia todos os InstantiateRemoteObject e últimos ObjectData existentes ao novo cliente.

### Criação de objeto (autoridade local)

1. Cliente Unity local registra objeto (RegisterObjectID).
2. Servidor retorna remoteID; cliente envia InstantiateRemoteObject que o servidor relaya.

### Atualização de estado

Dono envia ObjectData periodicamente; servidor só relaya para os outros e guarda o último snapshot.

### Remoção

Dono envia DeleteRemoteObject ou desconecta; servidor apaga estado e difunde remoção.

## Observações Práticas

-   **Autoridade:** o cliente que criou o objeto é o dono (isLocal=true) e é o único que envia estados; os demais só aplicam.
-   **Confiabilidade/ordem:** sem mecanismos de timestamp/interpolação no cliente; estado remoto é aplicado imediatamente na chegada.
-   **Rotação:** enviada como Euler (pode ter problemas de gimbal/aliasing se necessário algo mais robusto).
-   **Filas de envio no cliente:** pacotes são enfileirados até a conexão abrir e enviados depois.
-   **Segurança/sessões:** sem autenticação, salas/salas privadas ou validação de payload — servidor é "dumb relay + snapshot".
