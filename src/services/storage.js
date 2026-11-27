import { db } from './firebase'
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc,
  collection, getDocs, addDoc, query, orderBy, where, writeBatch,
  onSnapshot, deleteField,
} from 'firebase/firestore'
import { createCharacterTemplate } from '../utils/characterTemplate'

// Firestore collections
const CHARACTERS_COL = 'characters'
const NPCS_COL = 'npcs'
const MESSAGES_COL = 'messages'
const CONFIG_DOC = doc(db, 'config', 'settings')
const NOTES_COL = 'notes'
const SCENARIOS_COL = 'scenarios'
const MASTERS_COL = 'masters'
const ACTIVE_SCENARIO_DOC = doc(db, 'config', 'activeScenario')
const ACTIVE_TESTS_DOC = doc(db, 'config', 'activeTests')

const masterConfigDoc = (masterName) => doc(db, 'config', `master_${masterName}`)

export const storage = {
  // --- Config / Master Password ---
  async getMasterPassword() {
    const snap = await getDoc(CONFIG_DOC)
    return snap.exists() ? (snap.data().masterPassword || 'NadineAmelhor') : 'NadineAmelhor'
  },

  async setMasterPassword(password) {
    await setDoc(CONFIG_DOC, { masterPassword: password }, { merge: true })
  },

  // --- Masters ---
  async getMasters() {
    const snap = await getDocs(collection(db, MASTERS_COL))
    return snap.docs.map(d => d.data().name).filter(Boolean)
  },

  async createMaster(name) {
    await setDoc(doc(db, MASTERS_COL, name), { name })
  },

  onMastersChanged(callback) {
    return onSnapshot(collection(db, MASTERS_COL), snap => {
      callback(snap.docs.map(d => d.data().name).filter(Boolean))
    })
  },

  // --- Per-master Momentum ---
  async getMomentumForMaster(masterName) {
    const snap = await getDoc(masterConfigDoc(masterName))
    return snap.exists() && typeof snap.data().momentum === 'number' ? snap.data().momentum : 0
  },

  async setMomentumForMaster(masterName, value) {
    const clamped = Math.max(0, Math.min(6, value))
    await setDoc(masterConfigDoc(masterName), { momentum: clamped }, { merge: true })
  },

  onMomentumChangedForMaster(masterName, callback) {
    return onSnapshot(masterConfigDoc(masterName), snap => {
      callback(snap.exists() && typeof snap.data().momentum === 'number' ? snap.data().momentum : 0)
    })
  },

  // --- Per-master Complications ---
  async setComplicationsForMaster(masterName, value) {
    const clamped = Math.max(0, Math.min(6, value))
    await setDoc(masterConfigDoc(masterName), { complications: clamped }, { merge: true })
  },

  async addComplicationsForMaster(masterName, amount) {
    const snap = await getDoc(masterConfigDoc(masterName))
    const current = snap.exists() && typeof snap.data().complications === 'number' ? snap.data().complications : 0
    const clamped = Math.min(6, current + amount)
    await setDoc(masterConfigDoc(masterName), { complications: clamped }, { merge: true })
    return clamped - current // quanto realmente entrou (respeitando o teto de 6)
  },

  // Rerolagem: tira as complicações que a rolagem anterior somou e soma as da nova.
  // Retorna quanto a nova rolagem realmente somou.
  async replaceRollComplicationsForMaster(masterName, previousAdded, newAmount) {
    const snap = await getDoc(masterConfigDoc(masterName))
    const current = snap.exists() && typeof snap.data().complications === 'number' ? snap.data().complications : 0
    const base = Math.max(0, current - (previousAdded || 0))
    const next = Math.min(6, base + newAmount)
    await setDoc(masterConfigDoc(masterName), { complications: next }, { merge: true })
    return next - base
  },

  onComplicationsChangedForMaster(masterName, callback) {
    return onSnapshot(masterConfigDoc(masterName), snap => {
      callback(snap.exists() && typeof snap.data().complications === 'number' ? snap.data().complications : 0)
    })
  },

  // --- Per-master Settings ---
  async saveMasterSettingsForMaster(masterName, settings) {
    await setDoc(masterConfigDoc(masterName), { masterSettings: settings }, { merge: true })
  },

  onMasterSettingsChangedForMaster(masterName, callback) {
    const DEFAULT = { poderDaMagia: false, resistenciaPorAtributo: false, dadoDeDanoPorAtributo: false }
    return onSnapshot(masterConfigDoc(masterName), snap => {
      if (snap.exists() && snap.data().masterSettings) {
        callback({ ...DEFAULT, ...snap.data().masterSettings })
      } else {
        callback({ ...DEFAULT })
      }
    })
  },

  // --- Per-master Campaign Settings ---
  async saveCampaignSettingsForMaster(masterName, campaignSettings) {
    await setDoc(masterConfigDoc(masterName), { campaignSettings }, { merge: true })
  },

  onCampaignSettingsChangedForMaster(masterName, callback) {
    const DEFAULT_ORGS = [
      { name: 'Sessão M', active: false, affiliations: [] },
      { name: 'Majestic', active: false, affiliations: [] },
      { name: 'Divisão Folclore', active: false, affiliations: ['Monarcas', 'Totem', 'Encantados'] },
    ]
    return onSnapshot(masterConfigDoc(masterName), snap => {
      const data = snap.exists() ? snap.data().campaignSettings : null
      callback(data || { organizations: DEFAULT_ORGS })
    })
  },

  // --- Legacy global Momentum (kept for compatibility) ---
  async getMomentum() {
    const snap = await getDoc(CONFIG_DOC)
    if (snap.exists() && typeof snap.data().momentum === 'number') {
      return snap.data().momentum
    }
    return 0
  },

  async setMomentum(value) {
    const clamped = Math.max(0, Math.min(6, value))
    await setDoc(CONFIG_DOC, { momentum: clamped }, { merge: true })
  },

  // --- Characters ---
  async getCharacters() {
    const snap = await getDocs(collection(db, CHARACTERS_COL))
    return snap.docs.map(d => d.data())
  },

  async getCharacter(name) {
    const snap = await getDoc(doc(db, CHARACTERS_COL, name))
    return snap.exists() ? snap.data() : null
  },

  async characterExists(name) {
    // Check case-insensitive by fetching all names
    const chars = await this.getCharacters()
    return chars.some(c => c.name.toLowerCase() === name.toLowerCase())
  },

  async createCharacter(name, password, mestre = '') {
    const character = createCharacterTemplate(name, password)
    character.mestre = mestre
    await setDoc(doc(db, CHARACTERS_COL, name), character)
    return character
  },

  async setCharacterMestre(name, mestre) {
    await setDoc(doc(db, CHARACTERS_COL, name), { mestre }, { merge: true })
  },

  async setNpcMestre(name, mestre) {
    await setDoc(doc(db, NPCS_COL, name), { mestre }, { merge: true })
  },

  async migrateToMaster(defaultMaster) {
    const batch = writeBatch(db)
    const [charSnap, npcSnap, scenSnap] = await Promise.all([
      getDocs(collection(db, CHARACTERS_COL)),
      getDocs(collection(db, NPCS_COL)),
      getDocs(collection(db, SCENARIOS_COL)),
    ])
    charSnap.docs.forEach(d => { if (!d.data().mestre) batch.update(d.ref, { mestre: defaultMaster }) })
    npcSnap.docs.forEach(d => { if (!d.data().mestre) batch.update(d.ref, { mestre: defaultMaster }) })
    scenSnap.docs.forEach(d => { if (!d.data().mestre) batch.update(d.ref, { mestre: defaultMaster }) })
    await batch.commit()
  },

  async saveCharacter(character) {
    character.updatedAt = new Date().toISOString()
    await setDoc(doc(db, CHARACTERS_COL, character.name), character)
  },

  async deleteCharacter(name) {
    await deleteDoc(doc(db, CHARACTERS_COL, name))
  },

  async resetCharacterPassword(name, newPassword) {
    await setDoc(doc(db, CHARACTERS_COL, name), { password: newPassword }, { merge: true })
  },

  async getCharacterNames() {
    const chars = await this.getCharacters()
    return chars.map(c => c.name)
  },

  // --- Messages ---
  async getMessages() {
    const q = query(collection(db, MESSAGES_COL), orderBy('timestamp', 'asc'))
    const snap = await getDocs(q)
    return snap.docs.map(d => d.data())
  },

  async saveMessage(message) {
    await addDoc(collection(db, MESSAGES_COL), message)
  },

  async clearMessages() {
    const snap = await getDocs(collection(db, MESSAGES_COL))
    const batch = writeBatch(db)
    snap.docs.forEach(d => batch.delete(d.ref))
    await batch.commit()
  },

  // --- Real-time listeners ---
  onMessagesChanged(callback) {
    const q = query(collection(db, MESSAGES_COL), orderBy('timestamp', 'asc'))
    return onSnapshot(q, snap => {
      callback(snap.docs.map(d => d.data()))
    })
  },

  onMomentumChanged(callback) {
    return onSnapshot(CONFIG_DOC, snap => {
      if (snap.exists() && typeof snap.data().momentum === 'number') {
        callback(snap.data().momentum)
      } else {
        callback(0)
      }
    })
  },

  // --- Complications ---
  async setComplications(value) {
    const clamped = Math.max(0, Math.min(6, value))
    await setDoc(CONFIG_DOC, { complications: clamped }, { merge: true })
  },

  async addComplications(amount) {
    const snap = await getDoc(CONFIG_DOC)
    const current = snap.exists() && typeof snap.data().complications === 'number' ? snap.data().complications : 0
    const clamped = Math.min(6, current + amount)
    await setDoc(CONFIG_DOC, { complications: clamped }, { merge: true })
  },

  onComplicationsChanged(callback) {
    return onSnapshot(CONFIG_DOC, snap => {
      if (snap.exists() && typeof snap.data().complications === 'number') {
        callback(snap.data().complications)
      } else {
        callback(0)
      }
    })
  },

  // --- Master Settings ---
  async saveMasterSettings(settings) {
    await setDoc(CONFIG_DOC, { masterSettings: settings }, { merge: true })
  },

  onMasterSettingsChanged(callback) {
    const DEFAULT = { poderDaMagia: false, resistenciaPorAtributo: false, dadoDeDanoPorAtributo: false }
    return onSnapshot(CONFIG_DOC, snap => {
      if (snap.exists() && snap.data().masterSettings) {
        callback({ ...DEFAULT, ...snap.data().masterSettings })
      } else {
        callback({ ...DEFAULT })
      }
    })
  },

  onCharactersChanged(callback) {
    return onSnapshot(collection(db, CHARACTERS_COL), snap => {
      callback(snap.docs.map(d => d.data()))
    })
  },

  onCharacterChanged(name, callback) {
    return onSnapshot(doc(db, CHARACTERS_COL, name), snap => {
      callback(snap.exists() ? snap.data() : null)
    })
  },

  // --- NPCs ---
  async createNpc(name, mestre = '') {
    const character = createCharacterTemplate(name, '')
    character.isNpc = true
    character.mestre = mestre
    await setDoc(doc(db, NPCS_COL, name), character)
    return character
  },

  async saveNpc(character) {
    character.updatedAt = new Date().toISOString()
    await setDoc(doc(db, NPCS_COL, character.name), character)
  },

  async deleteNpc(name) {
    await deleteDoc(doc(db, NPCS_COL, name))
  },

  onNpcsChanged(callback) {
    return onSnapshot(collection(db, NPCS_COL), snap => {
      callback(snap.docs.map(d => d.data()))
    })
  },

  onNpcChanged(name, callback) {
    return onSnapshot(doc(db, NPCS_COL, name), snap => {
      callback(snap.exists() ? snap.data() : null)
    })
  },

  async updateNpcEmCena(name, value) {
    await setDoc(doc(db, NPCS_COL, name), { emCena: value }, { merge: true })
  },

  // --- Notes ---
  async createNote(title, description, tag, owner) {
    await addDoc(collection(db, NOTES_COL), {
      title,
      description,
      tag: tag || '',
      owner,
      createdAt: new Date().toISOString(),
    })
  },

  async updateNote(docId, title, description, tag) {
    await updateDoc(doc(db, NOTES_COL, docId), { title, description, tag: tag || '' })
  },

  async deleteNote(docId) {
    await deleteDoc(doc(db, NOTES_COL, docId))
  },

  onNotesChanged(callback, owner) {
    const q = query(collection(db, NOTES_COL), where('owner', '==', owner), orderBy('createdAt', 'desc'))
    return onSnapshot(q, snap => {
      callback(snap.docs.map(d => ({ ...d.data(), _id: d.id })))
    })
  },

  // --- Scenarios ---
  async createScenario(title, images, mestre = '') {
    await addDoc(collection(db, SCENARIOS_COL), {
      title,
      images,
      mestre,
      createdAt: new Date().toISOString(),
    })
  },

  async updateScenario(id, title, images) {
    await updateDoc(doc(db, SCENARIOS_COL, id), { title, images })
  },

  async deleteScenario(id) {
    await deleteDoc(doc(db, SCENARIOS_COL, id))
  },

  onScenariosChanged(callback) {
    const q = query(collection(db, SCENARIOS_COL), orderBy('createdAt', 'desc'))
    return onSnapshot(q, snap => {
      callback(snap.docs.map(d => ({ ...d.data(), _id: d.id })))
    })
  },

  async showScenario(scenarioId, imageUrl, imageIndex, shownTo) {
    await setDoc(ACTIVE_SCENARIO_DOC, { scenarioId, imageUrl, imageIndex, shownTo })
  },

  async updateActiveImage(imageUrl, imageIndex) {
    await updateDoc(ACTIVE_SCENARIO_DOC, { imageUrl, imageIndex })
  },

  async hideScenario() {
    await setDoc(ACTIVE_SCENARIO_DOC, { scenarioId: null, imageUrl: '', imageIndex: 0, shownTo: [] })
  },

  onActiveScenarioChanged(callback) {
    return onSnapshot(ACTIVE_SCENARIO_DOC, snap => {
      callback(snap.exists() ? snap.data() : null)
    })
  },

  // --- Active Tests ---
  async setActiveTest(playerName, testData) {
    await setDoc(ACTIVE_TESTS_DOC, { [playerName]: testData }, { merge: true })
  },

  async clearActiveTest(playerName) {
    try {
      await updateDoc(ACTIVE_TESTS_DOC, { [playerName]: deleteField() })
    } catch {
      // Document may not exist yet
    }
  },

  onActiveTestsChanged(callback) {
    return onSnapshot(ACTIVE_TESTS_DOC, snap => {
      callback(snap.exists() ? snap.data() : {})
    })
  },

  onPlayerTestChanged(playerName, callback) {
    return onSnapshot(ACTIVE_TESTS_DOC, snap => {
      const data = snap.exists() ? snap.data() : {}
      callback(data[playerName] || null)
    })
  },

  async spendFortune(characterName) {
    const snap = await getDoc(doc(db, CHARACTERS_COL, characterName))
    if (!snap.exists()) return
    const current = parseInt(snap.data().fortune) || 0
    if (current <= 0) return
    await setDoc(doc(db, CHARACTERS_COL, characterName), { fortune: String(current - 1) }, { merge: true })
  },
}
