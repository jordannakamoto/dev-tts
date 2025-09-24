import { OpenAIClient } from './openai-client.js';
import { AudioPlayer } from './audio-player.js';

export class StreamingProcessor {
  constructor() {
    this.openaiClient = new OpenAIClient();
    this.audioPlayer = new AudioPlayer();
    this.chunks = [];
    this.isProcessing = false;
  }

  async processAndStream(content, speed = 1.0, voice = 'sage', onProgress = null) {
    this.isProcessing = true;

    const prompt = await this.openaiClient.promptManager.getMarkdownPreprocessingPrompt(content);

    // Create streaming chat completion
    const stream = await this.openaiClient.client.chat.completions.create({
      model: 'gpt-5',
      messages: [{ role: 'user', content: prompt }],
      max_completion_tokens: 4000,
      reasoning_effort: 'minimal',
      verbosity: 'medium',
      stream: true
    });

    let currentChunk = '';
    let processedText = '';
    const audioQueue = [];
    let isPlaying = false;

    console.log('Starting GPT-5 streaming...');

    // Process streaming response
    for await (const chunk of stream) {
      if (!this.isProcessing) break;

      console.log('Received chunk:', JSON.stringify(chunk, null, 2));

      const content = chunk.choices[0]?.delta?.content || '';
      if (content) {
        console.log(`Got content: "${content}"`);
        currentChunk += content;
        processedText += content;

        // When we have a complete sentence/paragraph, send to TTS
        if (this.isCompleteSentence(currentChunk)) {
          console.log(`Streaming chunk: "${currentChunk.substring(0, 50)}..."`);

          // Generate audio for this chunk
          const audioPromise = this.openaiClient.generateSpeech(currentChunk.trim(), speed, voice);
          audioQueue.push(audioPromise);

          // Start playing if not already playing
          if (!isPlaying) {
            isPlaying = true;
            this.playQueue(audioQueue, onProgress);
          }

          currentChunk = '';
        }
      }
    }

    console.log('GPT-5 streaming completed. Total text:', processedText.length);

    // Handle remaining text
    if (currentChunk.trim()) {
      const audioPromise = this.openaiClient.generateSpeech(currentChunk.trim(), speed, voice);
      audioQueue.push(audioPromise);
    }

    // Wait for all audio to finish
    await this.waitForQueue(audioQueue);

    return processedText;
  }

  isCompleteSentence(text) {
    // Check if we have a complete sentence or paragraph
    const trimmed = text.trim();
    return trimmed.length > 100 && (
      trimmed.endsWith('.') ||
      trimmed.endsWith('!') ||
      trimmed.endsWith('?') ||
      trimmed.endsWith('\n\n') ||
      trimmed.includes('. ') // Has at least one complete sentence
    );
  }

  async playQueue(audioQueue, onProgress) {
    let index = 0;

    while (index < audioQueue.length && this.isProcessing) {
      try {
        const audioBuffer = await audioQueue[index];

        if (onProgress) {
          onProgress((index + 1) / audioQueue.length * 100);
        }

        await this.audioPlayer.play(audioBuffer, 1.0);
        index++;

      } catch (error) {
        console.error('Audio playback error:', error);
        index++;
      }
    }
  }

  async waitForQueue(audioQueue) {
    // Wait for all audio generation to complete
    try {
      await Promise.all(audioQueue);
    } catch (error) {
      console.error('Error waiting for audio queue:', error);
    }
  }

  stop() {
    this.isProcessing = false;
    this.audioPlayer.stop();
  }

  pause() {
    return this.audioPlayer.pause();
  }

  resume() {
    return this.audioPlayer.resume();
  }

  getStatus() {
    return this.audioPlayer.getStatus();
  }
}