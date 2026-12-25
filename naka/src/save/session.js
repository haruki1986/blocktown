import { copyMain, deletePerson, swapKept } from './copy-main.js';
import { SaveStore } from './save.js';
import { mapStorage } from './storage.js';

// 保存できなかった街も、ページを開いている間は覚えておく。
export class SessionStore extends SaveStore {
  #unsaved = new Map();
  #unkept = new Map();

  copyMain(base, id, source) {
    return this.#changeTown(id, current => copyMain(base, id, source, current));
  }

  swapKept(base, id) {
    return this.#changeTown(id, current => swapKept(mapStorage(base), id, current));
  }

  deletePerson(base, id) {
    if (base && (!deletePerson(base, id).ok || !deletePerson(mapStorage(base), id).ok)) return { ok: false };
    this.#unsaved.delete(id);
    this.#unkept.delete(id);
    this.forgetProfile(id);
    return { ok: true };
  }

  #changeTown(id, change) {
    if (this.#unkept.has(id)) return { ok: false, reason: 'full' };
    const result = change({
      profile: this.listProfiles().find(player => player.id === id),
      town: this.#unsaved.get(id),
    });
    if (result.ok) {
      this.#unsaved.delete(id);
      this.reloadProfiles(id);
    }
    return result;
  }

  loadTown(id) {
    if (this.#unsaved.has(id)) return { ok: true, town: this.#unsaved.get(id), unsaved: true };
    return super.loadTown(id);
  }

  saveTown(id, town) {
    const old = this.#unkept.get(id);
    if (old && !super.keepOldTown(id, old)) {
      this.#unsaved.set(id, town);
      return { ok: false };
    }
    this.#unkept.delete(id);
    const result = super.saveTown(id, town);
    if (result.ok) this.#unsaved.delete(id);
    else this.#unsaved.set(id, town);
    return result;
  }

  saveNewTown(id, town, unkeptOldTown) {
    if (unkeptOldTown) this.#unkept.set(id, unkeptOldTown);
    else this.#unkept.delete(id);
    return this.saveTown(id, town);
  }
}
