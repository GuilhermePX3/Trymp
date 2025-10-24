"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GenerateUniqueID = GenerateUniqueID;
const generatedIDs = new Set();
function GenerateUniqueID() {
    let uniqueID;
    do {
        uniqueID = Math.floor(Math.random() * 1e9).toString();
    } while (generatedIDs.has(uniqueID));
    generatedIDs.add(uniqueID);
    return uniqueID;
}
