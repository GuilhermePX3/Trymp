const generatedIDs: Set<string> = new Set()

export function GenerateUniqueID(): string {
    let uniqueID: string
    do {
        uniqueID = Math.floor(Math.random() * 1e9).toString()
    } while (generatedIDs.has(uniqueID))
    generatedIDs.add(uniqueID)
    return uniqueID
}
