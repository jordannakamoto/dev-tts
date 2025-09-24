import fs from 'fs/promises';
import path from 'path';
import { spawn } from 'child_process';
import os from 'os';
import { RealTimeAudioPlayer } from './real-time-audio-player.js';

export class AudioPlayer {
  constructor(useRealTimeControls = true) {
    this.useRealTimeControls = useRealTimeControls;
    this.realTimePlayer = null;
    this.isPlaying = false;
    this.isPaused = false;
    this.currentProcess = null;
    this.currentSpeed = 1.0;
    this.tempDir = path.join(os.tmpdir(), 'dev-tts');
    this.realTimeChecked = false;
  }

  async checkRealTimeSupport() {
    if (this.realTimeChecked) return;
    this.realTimeChecked = true;

    try {
      // Synchronously check if mpv is available
      const { execSync } = await import('child_process');

      try {
        execSync('which mpv', { stdio: 'pipe' });
        console.log('[DEBUG] mpv available - enabling real-time controls');
        this.realTimePlayer = new RealTimeAudioPlayer();
        return true;
      } catch {
        console.log('[DEBUG] mpv not available - using basic controls');
        this.realTimePlayer = null;
        return false;
      }
    } catch (error) {
      console.log('[DEBUG] Real-time controls not available, using basic player');
      this.realTimePlayer = null;
      return false;
    }
  }

  async ensureTempDir() {
    try {
      await fs.access(this.tempDir);
    } catch {
      await fs.mkdir(this.tempDir, { recursive: true });
    }
  }

  async play(audioBuffer, speed = 1.0, onProgress = null, textLength = 1000) {
    console.log(`[DEBUG] Starting audio playback, speed: ${speed}`);

    // Check for real-time support before playing
    if (this.useRealTimeControls && !this.realTimeChecked) {
      await this.checkRealTimeSupport();
    }

    // Use real-time player if available
    if (this.realTimePlayer) {
      console.log(`[DEBUG] Using real-time audio player`);
      return this.realTimePlayer.play(audioBuffer, speed, onProgress, textLength);
    }

    console.log(`[DEBUG] Using basic audio player`);

    // Check if this is a multiple response object
    if (audioBuffer.isMultiple) {
      console.log(`[DEBUG] Playing multiple audio chunks: ${audioBuffer.responses.length} chunks`);
      return this.playMultiple(audioBuffer.responses, speed, onProgress, textLength);
    }

    console.log(`[DEBUG] Playing single audio buffer`);

    await this.ensureTempDir();

    const tempFile = path.join(this.tempDir, `audio_${Date.now()}.mp3`);

    // Write audio buffer to temp file
    const arrayBuffer = await audioBuffer.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    await fs.writeFile(tempFile, buffer);

    return new Promise((resolve, reject) => {
      // Use afplay on macOS (speed control handled at TTS generation level)
      const args = [tempFile];
      // Note: Removed -r flag as it can cause playback issues

      console.log(`[DEBUG] Spawning afplay with args:`, args);
      this.currentProcess = spawn('afplay', args);
      this.isPlaying = true;
      this.currentSpeed = speed;

      this.currentProcess.on('close', (code) => {
        console.log(`[DEBUG] afplay process closed with code: ${code}`);
        this.isPlaying = false;
        this.currentProcess = null;

        // Clean up temp file
        fs.unlink(tempFile).catch(() => {});

        if (code === 0) {
          console.log(`[DEBUG] Audio playback completed successfully`);
          resolve();
        } else {
          console.log(`[DEBUG] Audio playback failed with code ${code}`);
          reject(new Error(`Audio playback failed with code ${code}`));
        }
      });

      this.currentProcess.on('error', (error) => {
        console.log(`[DEBUG] afplay process error:`, error);
        this.isPlaying = false;
        this.currentProcess = null;
        fs.unlink(tempFile).catch(() => {});
        reject(error);
      });

      // Simulate progress if callback provided
      if (onProgress) {
        // Estimate duration: ~150 words per minute, ~5 chars per word
        const estimatedDurationMs = (textLength / 5 / 150) * 60 * 1000 / speed;
        const progressInterval = this.simulateProgress(onProgress, estimatedDurationMs);

        // Clear interval when process completes
        this.currentProcess.on('close', () => {
          if (progressInterval) {
            clearInterval(progressInterval);
            onProgress(100); // Complete the progress
          }
        });
      }
    });
  }

  async playMultiple(audioResponses, speed = 1.0, onProgress = null, textLength = 1000) {
    console.log(`[DEBUG] Starting multiple chunk playback: ${audioResponses.length} chunks`);
    this.isPlaying = true;
    this.currentSpeed = speed;
    this.audioQueue = audioResponses;
    this.currentChunkIndex = 0;

    for (let i = 0; i < audioResponses.length; i++) {
      console.log(`[DEBUG] Playing chunk ${i + 1}/${audioResponses.length}`);
      this.currentChunkIndex = i;

      try {
        await this.playSingleChunk(audioResponses[i], speed, onProgress, textLength, i + 1, audioResponses.length);
        console.log(`[DEBUG] Chunk ${i + 1} completed`);
      } catch (error) {
        console.log(`[DEBUG] Chunk ${i + 1} failed:`, error);
        this.isPlaying = false;
        throw error;
      }

      // Check if we were stopped
      if (!this.isPlaying) {
        console.log(`[DEBUG] Playback stopped at chunk ${i + 1}`);
        break;
      }
    }

    console.log(`[DEBUG] Multiple chunk playback completed`);
    this.isPlaying = false;
    this.currentProcess = null;
  }

  async playSingleChunk(audioResponse, speed, onProgress, textLength, chunkIndex, totalChunks) {
    await this.ensureTempDir();

    const tempFile = path.join(this.tempDir, `audio_chunk_${Date.now()}_${chunkIndex}.mp3`);

    // Write audio buffer to temp file
    const arrayBuffer = await audioResponse.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    await fs.writeFile(tempFile, buffer);

    return new Promise((resolve, reject) => {
      // Use afplay on macOS (speed control handled at TTS generation level)
      const args = [tempFile];
      // Note: Removed -r flag as it can cause playback issues

      this.currentProcess = spawn('afplay', args);

      this.currentProcess.on('close', (code) => {
        // Clean up temp file
        fs.unlink(tempFile).catch(() => {});

        if (onProgress) {
          const progressPercent = (chunkIndex / totalChunks) * 100;
          onProgress(progressPercent);
        }

        this.currentProcess = null;

        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`Audio chunk ${chunkIndex} playback failed with code ${code}`));
        }
      });

      this.currentProcess.on('error', (error) => {
        fs.unlink(tempFile).catch(() => {});
        this.currentProcess = null;
        reject(error);
      });
    });
  }

  simulateProgress(callback, estimatedDurationMs) {
    let progress = 0;
    const updateInterval = 200; // Update every 200ms
    const increment = (100 * updateInterval) / estimatedDurationMs;

    const interval = setInterval(() => {
      if (!this.isPlaying || this.isPaused) {
        clearInterval(interval);
        return;
      }

      progress = Math.min(progress + increment, 99); // Never reach 100% until done
      callback(progress);

      if (progress >= 99) {
        clearInterval(interval);
      }
    }, updateInterval);

    return interval;
  }

  pause() {
    if (this.realTimePlayer) {
      return this.realTimePlayer.pause();
    }

    if (this.currentProcess && this.isPlaying && !this.isPaused) {
      // For macOS afplay, we need to kill the process since SIGSTOP doesn't work well
      this.currentProcess.kill('SIGTERM');
      this.isPaused = true;
      return true;
    }
    return false;
  }

  resume() {
    if (this.realTimePlayer) {
      return this.realTimePlayer.resume();
    }

    if (this.isPlaying && this.isPaused) {
      this.isPaused = false;
      // Note: Resume functionality would need to track position and restart from there
      // For simplicity, we just change the state - real resume would require position tracking
      return true;
    }
    return false;
  }

  stop() {
    if (this.realTimePlayer) {
      return this.realTimePlayer.stop();
    }

    if (this.currentProcess) {
      this.currentProcess.kill('SIGTERM');
      this.isPlaying = false;
      this.isPaused = false;
      this.currentProcess = null;
      return true;
    }
    return false;
  }

  changeSpeed(newSpeed) {
    if (this.realTimePlayer) {
      return this.realTimePlayer.changeSpeed(newSpeed);
    }

    // For real-time speed change, we'd need a more sophisticated audio player
    // For now, just store the new speed for the next audio segment
    this.currentSpeed = newSpeed;
    return newSpeed;
  }

  getStatus() {
    if (this.realTimePlayer) {
      return this.realTimePlayer.getStatus();
    }

    return {
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      speed: this.currentSpeed
    };
  }
}