import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import readline from 'readline';

export class ConfigManager {
  constructor() {
    this.configDir = path.join(os.homedir(), '.dev-tts');
    this.configFile = path.join(this.configDir, 'config.json');
  }

  async ensureConfigDir() {
    try {
      await fs.access(this.configDir);
    } catch {
      await fs.mkdir(this.configDir, { recursive: true });
    }
  }

  async loadConfig() {
    try {
      const data = await fs.readFile(this.configFile, 'utf8');
      return JSON.parse(data);
    } catch {
      return {};
    }
  }

  async saveConfig(config) {
    await this.ensureConfigDir();
    await fs.writeFile(this.configFile, JSON.stringify(config, null, 2));
  }

  async getApiKey(ui = null) {
    // First check environment variables (check common variants)
    const envKey = process.env.OPENAI_API_KEY || process.env.OPENAI_KEY;
    if (envKey && envKey.trim()) {
      return envKey.trim();
    }

    // Then check saved config
    const config = await this.loadConfig();
    if (config.openaiApiKey) {
      return config.openaiApiKey;
    }

    // Stop any UI spinners before prompting
    if (ui) {
      ui.stopProcessingStatus();
    }

    // Ask user to enter it
    return await this.promptForApiKey();
  }

  async promptForApiKey() {
    // Clear any spinner output
    console.log('\n');

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    return new Promise((resolve) => {
      console.log('OpenAI API key not found in environment or config.');
      rl.question('Please enter your OpenAI API key: ', async (apiKey) => {
        if (apiKey.trim()) {
          // Save it for future use
          const config = await this.loadConfig();
          config.openaiApiKey = apiKey.trim();
          await this.saveConfig(config);
          console.log('API key saved for future use.');
        }
        rl.close();
        resolve(apiKey.trim());
      });
    });
  }

  async getDefaultSettings() {
    const config = await this.loadConfig();
    return {
      speed: config.defaultSpeed || 1.0,
      voice: config.voice || 'sage',  // Changed default to sage
      autoSpeedUp: config.autoSpeedUp !== false, // default true
      fastSpeedMultiplier: config.fastSpeedMultiplier || 1.4
    };
  }

  async updateSettings(newSettings) {
    const config = await this.loadConfig();
    Object.assign(config, newSettings);
    await this.saveConfig(config);
  }

  async resetApiKey() {
    const config = await this.loadConfig();
    delete config.openaiApiKey;
    await this.saveConfig(config);
  }

  async forcePromptApiKey(ui = null) {
    // Stop any UI spinners before prompting
    if (ui) {
      ui.stopProcessingStatus();
    }

    console.log('\n');
    console.log('Current API key is invalid or expired.');
    return await this.promptForApiKey();
  }
}