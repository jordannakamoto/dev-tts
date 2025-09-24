import fs from 'fs/promises';
import path from 'path';
import os from 'os';

export class CostTracker {
  constructor() {
    this.configDir = path.join(os.homedir(), '.dev-tts');
    this.costFile = path.join(this.configDir, 'costs.json');

    // Current pricing (as of 2025)
    this.pricing = {
      'gpt-5': {
        input: 1.25 / 1000000,   // $1.25 per 1M tokens
        output: 10 / 1000000     // $10 per 1M tokens
      },
      'gpt-5-mini': {
        input: 0.25 / 1000000,   // $0.25 per 1M tokens
        output: 2 / 1000000      // $2 per 1M tokens
      },
      'tts-1': {
        input: 15 / 1000000      // $15 per 1M characters
      }
    };
  }

  async ensureConfigDir() {
    try {
      await fs.access(this.configDir);
    } catch {
      await fs.mkdir(this.configDir, { recursive: true });
    }
  }

  async loadCosts() {
    try {
      const data = await fs.readFile(this.costFile, 'utf8');
      return JSON.parse(data);
    } catch {
      return {
        total: 0,
        sessions: [],
        breakdown: {
          'gpt-5': 0,
          'gpt-5-mini': 0,
          'tts-1': 0
        }
      };
    }
  }

  async saveCosts(costs) {
    await this.ensureConfigDir();
    await fs.writeFile(this.costFile, JSON.stringify(costs, null, 2));
  }

  async trackUsage(model, inputTokens = 0, outputTokens = 0, characters = 0) {
    const costs = await this.loadCosts();

    let sessionCost = 0;
    const modelPricing = this.pricing[model];

    if (modelPricing) {
      if (model.startsWith('gpt-')) {
        sessionCost = (inputTokens * modelPricing.input) + (outputTokens * modelPricing.output);
      } else if (model === 'tts-1') {
        sessionCost = characters * modelPricing.input;
      }
    }

    // Update totals
    costs.total += sessionCost;
    costs.breakdown[model] = (costs.breakdown[model] || 0) + sessionCost;

    // Add session record
    costs.sessions.push({
      timestamp: new Date().toISOString(),
      model,
      inputTokens,
      outputTokens,
      characters,
      cost: sessionCost
    });

    // Keep only last 100 sessions
    if (costs.sessions.length > 100) {
      costs.sessions = costs.sessions.slice(-100);
    }

    await this.saveCosts(costs);
    return sessionCost;
  }

  async getCostSummary() {
    const costs = await this.loadCosts();
    return {
      totalCost: costs.total,
      breakdown: costs.breakdown,
      recentSessions: costs.sessions.slice(-10),
      sessionCount: costs.sessions.length
    };
  }

  async resetCosts() {
    const emptyCosts = {
      total: 0,
      sessions: [],
      breakdown: {
        'gpt-5': 0,
        'gpt-5-mini': 0,
        'tts-1': 0
      }
    };
    await this.saveCosts(emptyCosts);
  }

  formatCost(cost) {
    if (cost < 0.01) {
      return `$${(cost * 1000).toFixed(3)}k`; // Show in thousandths for very small amounts
    }
    return `$${cost.toFixed(3)}`;
  }
}