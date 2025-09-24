import { spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

export class RealTimeAudioPlayer {
  constructor() {
    this.isPlaying = false;
    this.isPaused = false;
    this.currentSpeed = 1.0;
    this.currentProcess = null;
    this.position = 0;
    this.duration = 0;
    this.tempDir = path.join(os.tmpdir(), 'dev-tts');
    this.stdinCommands = null;
  }

  async ensureTempDir() {
    try {
      await fs.access(this.tempDir);
    } catch {
      await fs.mkdir(this.tempDir, { recursive: true });
    }
  }

  async play(audioBuffer, speed = 1.0, onProgress = null, textLength = 1000) {
    console.log(`[DEBUG] RealTime: Starting playback at speed ${speed}`);

    // Handle multiple audio chunks
    if (audioBuffer.isMultiple) {
      return this.playMultiple(audioBuffer.responses, speed, onProgress, textLength);
    }

    await this.ensureTempDir();
    const tempFile = path.join(this.tempDir, `audio_${Date.now()}.mp3`);
    const socketFile = path.join(this.tempDir, `mpv_socket_${Date.now()}`);

    try {
      // Write audio buffer to temp file
      const arrayBuffer = await audioBuffer.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      await fs.writeFile(tempFile, buffer);

      return new Promise((resolve, reject) => {
        // Use mpv with socket-based IPC
        const args = [
          '--no-video',           // Audio only
          '--really-quiet',       // Minimize output
          '--no-terminal',        // Don't take over terminal
          '--input-terminal=no',  // Disable terminal input handling
          '--idle=no',            // Exit when file ends
          `--input-ipc-server=${socketFile}`, // Use socket for IPC
          `--speed=${speed}`,     // Set initial speed
          tempFile
        ];

        console.log(`[DEBUG] RealTime: Starting mpv with socket IPC: ${socketFile}`);

        this.currentProcess = spawn('mpv', args, {
          stdio: ['ignore', 'pipe', 'pipe'] // Only capture stdout/stderr
        });

        this.socketFile = socketFile;

        this.isPlaying = true;
        this.isPaused = false;
        this.currentSpeed = speed;

        // Capture stderr to see mpv messages
        this.currentProcess.stderr.on('data', (data) => {
          console.log(`[DEBUG] mpv stderr:`, data.toString());
        });

        // Capture stdout for any responses
        this.currentProcess.stdout.on('data', (data) => {
          console.log(`[DEBUG] mpv stdout:`, data.toString());
        });

        this.currentProcess.on('close', (code) => {
          console.log(`[DEBUG] RealTime: mpv closed with code ${code}`);
          this.isPlaying = false;
          this.currentProcess = null;

          // Clean up temp file and socket
          fs.unlink(tempFile).catch(() => {});
          fs.unlink(socketFile).catch(() => {});

          if (code === 0) {
            resolve();
          } else {
            reject(new Error(`Audio playback failed with code ${code}`));
          }
        });

        this.currentProcess.on('error', (error) => {
          console.log(`[DEBUG] RealTime: mpv process error:`, error);
          this.cleanup();
          fs.unlink(tempFile).catch(() => {});
          reject(error);
        });

        // Wait for socket to be created, then verify it exists
        setTimeout(async () => {
          try {
            await fs.access(socketFile);
            console.log(`[DEBUG] RealTime: Socket file created successfully: ${socketFile}`);
          } catch (error) {
            console.log(`[DEBUG] RealTime: Socket file not found: ${socketFile}`, error.message);
          }
        }, 500);

        // Set up progress tracking
        if (onProgress) {
          this.startProgressTracking(onProgress, textLength);
        }
      });

    } catch (error) {
      console.log(`[DEBUG] RealTime: Playback error:`, error);
      throw error;
    }
  }

  async sendCommand(command) {
    if (this.socketFile && this.currentProcess) {
      console.log(`[DEBUG] RealTime: Sending mpv socket command:`, JSON.stringify(command));

      try {
        const net = await import('net');
        const client = net.createConnection(this.socketFile, () => {
          const jsonCommand = JSON.stringify(command) + '\n';
          console.log(`[DEBUG] RealTime: Writing to socket:`, jsonCommand.trim());
          client.write(jsonCommand);
          client.end();
          console.log(`[DEBUG] RealTime: Command sent to socket successfully`);
        });

        client.on('data', (data) => {
          console.log(`[DEBUG] RealTime: Socket response:`, data.toString());
        });

        client.on('error', (error) => {
          console.log(`[DEBUG] RealTime: Socket error:`, error.message);
          console.log(`[DEBUG] RealTime: Socket file exists:`, this.socketFile);
        });

        client.on('close', () => {
          console.log(`[DEBUG] RealTime: Socket connection closed`);
        });

      } catch (error) {
        console.log(`[DEBUG] RealTime: Error connecting to socket:`, error.message);
      }
    } else {
      console.log(`[DEBUG] RealTime: Cannot send command - socket or process not available`);
      console.log(`[DEBUG] RealTime: Socket file:`, this.socketFile);
      console.log(`[DEBUG] RealTime: Process exists:`, !!this.currentProcess);
    }
  }

  async playMultiple(audioResponses, speed = 1.0, onProgress = null, textLength = 1000) {
    console.log(`[DEBUG] RealTime: Playing ${audioResponses.length} chunks`);

    for (let i = 0; i < audioResponses.length; i++) {
      if (!this.isPlaying) break;

      console.log(`[DEBUG] RealTime: Playing chunk ${i + 1}/${audioResponses.length}`);

      try {
        await this.play(audioResponses[i], speed, (progress) => {
          if (onProgress) {
            const totalProgress = ((i / audioResponses.length) * 100) + (progress / audioResponses.length);
            onProgress(totalProgress);
          }
        }, textLength / audioResponses.length);
      } catch (error) {
        console.log(`[DEBUG] RealTime: Chunk ${i + 1} failed:`, error);
        throw error;
      }
    }
  }

  pause() {
    if (this.isPlaying && !this.isPaused) {
      this.isPaused = true;
      this.sendCommand({"command": ["set_property", "pause", true]});
      console.log(`[DEBUG] RealTime: Paused`);
      return true;
    }
    return false;
  }

  resume() {
    if (this.isPlaying && this.isPaused) {
      this.isPaused = false;
      this.sendCommand({"command": ["set_property", "pause", false]});
      console.log(`[DEBUG] RealTime: Resumed`);
      return true;
    }
    return false;
  }

  stop() {
    console.log(`[DEBUG] RealTime: Stopping playback`);
    this.isPlaying = false;
    this.isPaused = false;
    this.sendCommand({"command": ["quit"]});
    this.cleanup();
    return true;
  }

  changeSpeed(newSpeed) {
    console.log(`[DEBUG] RealTime: Changing speed to ${newSpeed}x`);
    this.currentSpeed = newSpeed;

    if (this.isPlaying && this.currentProcess) {
      this.sendCommand({"command": ["set_property", "speed", newSpeed]});
    }

    return newSpeed;
  }

  getStatus() {
    return {
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      speed: this.currentSpeed,
      position: this.position,
      duration: this.duration
    };
  }

  cleanup() {
    if (this.currentProcess) {
      this.currentProcess.kill('SIGTERM');
      this.currentProcess = null;
    }
  }

  startProgressTracking(onProgress, textLength) {
    if (!onProgress) return;

    // Estimate duration based on text length and current speed
    const estimatedDurationMs = (textLength / 5 / 150) * 60 * 1000 / this.currentSpeed;
    const updateInterval = 200;
    let progress = 0;

    const interval = setInterval(() => {
      if (!this.isPlaying || this.isPaused) {
        clearInterval(interval);
        return;
      }

      progress += (100 * updateInterval) / estimatedDurationMs;
      progress = Math.min(progress, 99);

      this.position = (progress / 100) * estimatedDurationMs;
      onProgress(progress);

      if (progress >= 99) {
        clearInterval(interval);
      }
    }, updateInterval);
  }
}