const fs = require('fs');
const path = require('path');

class SearchIndex {
  constructor(storage) {
    this.storage = storage;
    this.entries = new Map(); // contractId -> indexRecord
    this.loadOrRebuild();
  }

  loadOrRebuild() {
    const saved = this.storage.readJsonSync('index/search.json', null);
    if (saved && Array.isArray(saved.items)) {
      this.entries.clear();
      for (const item of saved.items) {
        if (item && item.id) this.entries.set(item.id, item);
      }
    } else {
      this.rebuildSync();
    }
  }

  buildEntryForContract(contract) {
    const counterparties = this.storage.listJsonDirSync('counterparties');
    const cp = counterparties.find((c) => c.id === contract.counterpartyId);
    const versions = this.storage.readJsonSync(`contracts/${contract.id}/versions.json`, []);
    let extractedText = '';
    for (const v of versions) {
      if (v.extractedTextPath) {
        try {
          const abs = this.storage.safePath(v.extractedTextPath);
          if (fs.existsSync(abs)) {
            extractedText += ' ' + fs.readFileSync(abs, 'utf8').slice(0, 50000);
          }
        } catch {
          // ignore missing text cache
        }
      }
    }

    const searchBlob = [
      contract.referenceId,
      contract.title,
      contract.type,
      contract.status,
      contract.department,
      contract.entity,
      contract.governingLaw,
      contract.jurisdiction,
      contract.arbitrationSeat,
      contract.description,
      cp ? `${cp.name} ${cp.gstin || ''} ${cp.pan || ''}` : contract.counterpartyName || '',
      extractedText
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return {
      id: contract.id,
      referenceId: contract.referenceId,
      title: contract.title,
      type: contract.type,
      status: contract.status,
      counterpartyId: contract.counterpartyId,
      counterpartyName: cp ? cp.name : contract.counterpartyName || '',
      value: Number(contract.value || 0),
      currency: contract.currency || 'INR',
      startDate: contract.startDate || '',
      endDate: contract.endDate || '',
      noticeDeadlineDate: contract.noticeDeadlineDate || '',
      department: contract.department || '',
      entity: contract.entity || '',
      ownerId: contract.ownerId,
      confidentiality: contract.confidentiality || 'Standard',
      archived: Boolean(contract.archived),
      legalHold: Boolean(contract.legalHold),
      legacyNeedsReview: Boolean(contract.legacyNeedsReview),
      ocrPending: versions.some((v) => v.ocrPending),
      updatedAt: contract.updatedAt || contract.createdAt,
      searchBlob
    };
  }

  rebuildSync() {
    this.entries.clear();
    const dirs = this.storage.listSubdirsSync('contracts');
    for (const id of dirs) {
      const contract = this.storage.readJsonSync(`contracts/${id}/contract.json`, null);
      if (contract) {
        this.entries.set(id, this.buildEntryForContract(contract));
      }
    }
    this.persistSync();
    return this.entries.size;
  }

  async indexContract(contract) {
    this.entries.set(contract.id, this.buildEntryForContract(contract));
    await this.storage.writeJson('index/search.json', {
      rebuiltAt: new Date().toISOString(),
      items: Array.from(this.entries.values())
    });
  }

  persistSync() {
    const target = this.storage.safePath('index/search.json');
    this.storage.atomicWriteFileSync(
      target,
      JSON.stringify(
        {
          rebuiltAt: new Date().toISOString(),
          items: Array.from(this.entries.values())
        },
        null,
        2
      )
    );
  }

  search({ q = '', status = '', type = '', department = '', entity = '', includeArchived = false } = {}) {
    const terms = String(q || '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const results = [];
    for (const item of this.entries.values()) {
      if (!includeArchived && item.archived) continue;
      if (status && item.status !== status) continue;
      if (type && item.type !== type) continue;
      if (department && item.department !== department) continue;
      if (entity && item.entity !== entity) continue;
      if (terms.length > 0) {
        const allMatch = terms.every((t) => item.searchBlob.includes(t));
        if (!allMatch) continue;
      }
      const { searchBlob, ...summary } = item;
      results.push(summary);
    }
    return results.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }
}

module.exports = { SearchIndex };
