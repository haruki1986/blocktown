import { copyMain } from './copy-main.js';
import { SaveStore } from './save.js';

// 保存できなかった街も、ページを開いている間は覚えておく。
export class SessionStore extends SaveStore {
  #unsaved = new Map();
  #unkept = new Map();

  copyMain(base, id) {
    const result = copyMain(base, id);
    if (result.ok) {
      this.#unsaved.delete(id);
      this.#unkept.delete(id);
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
