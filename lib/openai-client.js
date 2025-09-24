import OpenAI from 'openai';
import fs from 'fs/promises';
import path from 'path';
import { PromptManager } from './prompt-manager.js';
import { CostTracker } from './cost-tracker.js';

export class OpenAIClient {
  constructor() {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY environment variable is required');
    }
    this.client = new OpenAI({ apiKey });
    this.apiKey = apiKey;
    this.promptManager = new PromptManager();
    this.costTracker = new CostTracker();
  }

  async testApiKey() {
    try {
      // Test with a minimal request
      await this.client.chat.completions.create({
        model: 'gpt-3.5-turbo',
        messages: [{ role: 'user', content: 'test' }],
        max_completion_tokens: 1
      });
      return true;
    } catch (error) {
      if (error.status === 401) {
        throw new Error('Invalid API key. Please check your OpenAI API key.');
      } else if (error.status === 429) {
        throw new Error('API quota exceeded. Please check your OpenAI billing.');
      }
      throw error;
    }
  }

  async preprocessMarkdown(content) {
    try {
      console.log('Getting prompt from prompt manager...');
      const prompt = await this.promptManager.getMarkdownPreprocessingPrompt(content);
      console.log(`Prompt length: ${prompt.length} characters`);

      console.log('Making GPT-5 API call...');
      const response = await this.client.chat.completions.create({
        model: 'gpt-4o',  // Fallback to gpt-4o in case gpt-5 isn't available
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 4000,
        temperature: 0.1
      });

      console.log('GPT API call completed successfully');

      // Track API usage costs
      const usage = response.usage;
      if (usage) {
        await this.costTracker.trackUsage('gpt-4o', usage.prompt_tokens, usage.completion_tokens);
      }

      return response.choices[0].message.content;

    } catch (error) {
      console.error('GPT API Error:', error.message);
      console.error('Error details:', error);
      throw error;
    }
  }

  async *preprocessMarkdownStreaming(content) {
    try {
      console.log('Getting prompt from prompt manager...');
      const prompt = await this.promptManager.getMarkdownPreprocessingPrompt(content);
      console.log(`Prompt length: ${prompt.length} characters`);

      console.log('Making streaming GPT-5 API call...');
      const stream = await this.client.chat.completions.create({
        model: 'gpt-4o',  // Fallback to gpt-4o in case gpt-5 isn't available
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 4000,
        temperature: 0.1,
        stream: true
      });

      let fullContent = '';
      let totalTokens = { prompt: 0, completion: 0 };

      for await (const chunk of stream) {
        if (chunk.choices[0]?.delta?.content) {
          const content = chunk.choices[0].delta.content;
          fullContent += content;
          yield content;
        }

        // Track usage from the final chunk
        if (chunk.usage) {
          totalTokens.prompt = chunk.usage.prompt_tokens;
          totalTokens.completion = chunk.usage.completion_tokens;
        }
      }

      console.log('Streaming GPT API call completed successfully');

      // Track API usage costs
      if (totalTokens.prompt > 0 || totalTokens.completion > 0) {
        await this.costTracker.trackUsage('gpt-4o', totalTokens.prompt, totalTokens.completion);
      }

      return fullContent;

    } catch (error) {
      console.error('GPT API Error:', error.message);
      console.error('Error details:', error);
      throw error;
    }
  }

  async generateSpeech(text, speed = 1.0, voice = 'sage') {
    const MAX_CHARS = 4096;

    if (text.length <= MAX_CHARS) {
      // Single request for short text
      const response = await this.client.audio.speech.create({
        model: 'tts-1',
        voice: voice,
        input: text,
        speed: speed
      });

      // Track TTS usage (charged by character)
      await this.costTracker.trackUsage('tts-1', 0, 0, text.length);

      return response;
    } else {
      // Chunk text for longer content
      const chunks = this.chunkText(text, MAX_CHARS);
      const audioResponses = [];

      for (const chunk of chunks) {
        const response = await this.client.audio.speech.create({
          model: 'tts-1',
          voice: voice,
          input: chunk,
          speed: speed
        });
        audioResponses.push(response);
      }

      // Track TTS usage for all chunks
      await this.costTracker.trackUsage('tts-1', 0, 0, text.length);

      // Return multiple audio responses for sequential playback
      return { isMultiple: true, responses: audioResponses };
    }
  }


  chunkText(text, maxChars) {
    if (text.length <= maxChars) return [text];

    const chunks = [];
    let currentChunk = '';
    const sentences = text.split(/[.!?]\s+/);

    for (const sentence of sentences) {
      const potentialChunk = currentChunk + (currentChunk ? '. ' : '') + sentence;

      if (potentialChunk.length > maxChars && currentChunk) {
        // Add period back to complete the sentence
        chunks.push(currentChunk + '.');
        currentChunk = sentence;
      } else {
        currentChunk = potentialChunk;
      }
    }

    if (currentChunk) {
      chunks.push(currentChunk);
    }

    return chunks;
  }

  async getCostSummary() {
    return await this.costTracker.getCostSummary();
  }
}