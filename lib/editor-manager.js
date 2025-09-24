import { spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

export class EditorManager {
  constructor() {
    this.tempDir = path.join(os.tmpdir(), 'dev-tts-edit');
  }

  async ensureTempDir() {
    try {
      await fs.access(this.tempDir);
    } catch {
      await fs.mkdir(this.tempDir, { recursive: true });
    }
  }

  getPreferredEditor() {
    // Check environment variables first
    const envEditor = process.env.EDITOR || process.env.VISUAL;
    if (envEditor) return envEditor;

    // Check for common lightweight editors in order of preference
    const editors = [
      'micro',    // Lightweight terminal editor
      'nano',     // Very common and simple
      'vim',      // Usually available
      'vi',       // Fallback
      'code',     // VS Code (if available)
    ];

    return editors[0]; // Default to micro, will fallback to others if not found
  }

  async editText(content, filename = 'temp-edit.txt') {
    await this.ensureTempDir();

    const tempFile = path.join(this.tempDir, filename);

    // Write content to temp file
    await fs.writeFile(tempFile, content, 'utf8');

    const editor = this.getPreferredEditor();

    return new Promise((resolve, reject) => {
      console.log(`\nOpening ${filename} in ${editor}...`);
      console.log('Save and exit the editor to continue.\n');

      const editorProcess = spawn(editor, [tempFile], {
        stdio: 'inherit',
        shell: true
      });

      editorProcess.on('close', async (code) => {
        try {
          if (code === 0) {
            // Read the edited content
            const editedContent = await fs.readFile(tempFile, 'utf8');

            // Clean up temp file
            await fs.unlink(tempFile).catch(() => {});

            resolve(editedContent);
          } else {
            await fs.unlink(tempFile).catch(() => {});
            reject(new Error(`Editor exited with code ${code}`));
          }
        } catch (error) {
          reject(error);
        }
      });

      editorProcess.on('error', async (error) => {
        await fs.unlink(tempFile).catch(() => {});

        if (error.code === 'ENOENT') {
          reject(new Error(`Editor '${editor}' not found. Please install it or set the EDITOR environment variable.`));
        } else {
          reject(error);
        }
      });
    });
  }

  async checkEditorAvailable() {
    const editor = this.getPreferredEditor();

    return new Promise((resolve) => {
      const testProcess = spawn('which', [editor], { stdio: 'pipe' });

      testProcess.on('close', (code) => {
        resolve(code === 0);
      });

      testProcess.on('error', () => {
        resolve(false);
      });
    });
  }

  listAvailableEditors() {
    return [
      { name: 'micro', description: 'Modern terminal editor (recommended)' },
      { name: 'nano', description: 'Simple and user-friendly' },
      { name: 'vim', description: 'Powerful modal editor' },
      { name: 'vi', description: 'Classic text editor' },
      { name: 'code', description: 'Visual Studio Code' }
    ];
  }
}