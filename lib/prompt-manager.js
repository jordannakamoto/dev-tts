import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { EditorManager } from './editor-manager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class PromptManager {
  constructor() {
    this.promptsDir = path.join(__dirname, '..', 'prompts');
    this.editorManager = new EditorManager();
  }

  async loadPrompt(promptName) {
    try {
      const promptPath = path.join(this.promptsDir, `${promptName}.txt`);
      return await fs.readFile(promptPath, 'utf8');
    } catch (error) {
      throw new Error(`Failed to load prompt '${promptName}': ${error.message}`);
    }
  }

  async getMarkdownPreprocessingPrompt(content) {
    const basePrompt = await this.loadPrompt('markdown-preprocessing');
    const voiceCharacteristics = await this.loadPrompt('voice-characteristics');

    return `${basePrompt}

Voice Characteristics:
${voiceCharacteristics}

Here's the document to preprocess:

${content}`;
  }

  async listAvailablePrompts() {
    try {
      const files = await fs.readdir(this.promptsDir);
      return files
        .filter(file => file.endsWith('.txt'))
        .map(file => file.replace('.txt', ''));
    } catch (error) {
      return [];
    }
  }

  async savePrompt(promptName, content) {
    try {
      const promptPath = path.join(this.promptsDir, `${promptName}.txt`);
      await fs.writeFile(promptPath, content, 'utf8');
      return true;
    } catch (error) {
      throw new Error(`Failed to save prompt '${promptName}': ${error.message}`);
    }
  }

  async editPrompt(promptName) {
    try {
      // Load existing content
      const currentContent = await this.loadPrompt(promptName);

      // Edit using the editor manager
      const editedContent = await this.editorManager.editText(
        currentContent,
        `${promptName}.txt`
      );

      // Save the edited content
      await this.savePrompt(promptName, editedContent);

      return true;
    } catch (error) {
      throw new Error(`Failed to edit prompt '${promptName}': ${error.message}`);
    }
  }

  async createNewPrompt(promptName, initialContent = '') {
    try {
      // Edit the initial content
      const editedContent = await this.editorManager.editText(
        initialContent,
        `${promptName}.txt`
      );

      // Save the new prompt
      await this.savePrompt(promptName, editedContent);

      return true;
    } catch (error) {
      throw new Error(`Failed to create prompt '${promptName}': ${error.message}`);
    }
  }

  async checkEditorAvailable() {
    return await this.editorManager.checkEditorAvailable();
  }

  getAvailableEditors() {
    return this.editorManager.listAvailableEditors();
  }
}