using UnityEngine;

[CreateAssetMenu(fileName = "NewServerObjectPrefabs", menuName = "ScriptableObjects/ServerObjectPrefabs", order = 1)]
public class ServerObjectPrefabs : ScriptableObject
{
    public SyncObject[] serverPrefabs;

    private void OnValidate()
    {
        for (int i = 0; i < serverPrefabs.Length; i++)
        {
            if (serverPrefabs[i] != null)
            {
                serverPrefabs[i].prefabIndex = (short)i;
                serverPrefabs[i].isLocal = false;

                for (int j = i + 1; j < serverPrefabs.Length; j++)
                {
                    if (serverPrefabs[j] != null && serverPrefabs[j] == serverPrefabs[i])
                    {
                        serverPrefabs[j] = null;
                    }
                }
            }
        }
    }
}