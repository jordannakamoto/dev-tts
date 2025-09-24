import { OpenAIClient } from './openai-client.js';

export class MarkdownProcessor {
  constructor() {
    this.openaiClient = new OpenAIClient();
  }

  async process(content) {
    console.log('Processing content with GPT-5...');
    console.log(`Content length: ${content.length} characters`);

    // Process entire content as one piece for better coherence
    const processed = await this.openaiClient.preprocessMarkdown(content);

    console.log('GPT-5 processing complete');
    console.log(`Processed text length: ${processed.length} characters`);

    return {
      text: processed,
      speed: 1.0 // Let auto-speed handle individual parts during playback
    };
  }

  async *processStreaming(content, onProgress = null) {
    console.log('Processing content with streaming GPT-5...');
    console.log(`Content length: ${content.length} characters`);

    let processedText = '';
    let chunkBuffer = '';
    let progress = 0;

    try {
      const stream = this.openaiClient.preprocessMarkdownStreaming(content);

      for await (const chunk of stream) {
        processedText += chunk;
        chunkBuffer += chunk;
        progress += chunk.length;

        if (onProgress) {
          onProgress(progress);
        }

        // Yield complete sentences when we have enough content
        if (chunkBuffer.length >= 100) {
          const sentences = this.extractCompleteSentences(chunkBuffer);
          if (sentences.length > 0) {
            yield sentences.join(' ');
            chunkBuffer = chunkBuffer.substring(sentences.join(' ').length);
          }
        }
      }

      // Yield any remaining content
      if (chunkBuffer.trim()) {
        yield chunkBuffer;
      }

      console.log('Streaming GPT-5 processing complete');
      console.log(`Total processed text length: ${processedText.length} characters`);

    } catch (error) {
      console.error('Streaming processing error:', error);
      throw error;
    }
  }

  extractCompleteSentences(text) {
    const sentences = text.match(/[^.!?]*[.!?]/g);
    return sentences || [];
  }

  parseSegments(content) {
    // Simple segment parsing - in a real implementation you'd use a proper markdown parser
    const segments = [];
    let currentSegment = '';
    let inCodeBlock = false;

    const lines = content.split('\n');

    for (const line of lines) {
      if (line.startsWith('```')) {
        if (inCodeBlock) {
          // End of code block
          segments.push({
            type: 'code',
            content: currentSegment,
            language: 'unknown'
          });
          currentSegment = '';
          inCodeBlock = false;
        } else {
          // Start of code block
          if (currentSegment.trim()) {
            segments.push({
              type: 'markdown',
              content: currentSegment
            });
          }
          currentSegment = '';
          inCodeBlock = true;
        }
      } else {
        currentSegment += line + '\n';
      }
    }

    if (currentSegment.trim()) {
      segments.push({
        type: inCodeBlock ? 'code' : 'markdown',
        content: currentSegment
      });
    }

    return segments;
  }

  determineSpeed(text) {
    // Check for fast-read markers
    if (text.includes('[FAST]')) {
      return 1.4; // 40% faster
    }

    // Auto-detect content that should be read faster
    const fastPatterns = [
      /code block|function|algorithm|data structure/i,
      /import|export|dependency|package/i,
      /configuration|setting|parameter/i
    ];

    for (const pattern of fastPatterns) {
      if (pattern.test(text)) {
        return 1.25; // 25% faster
      }
    }

    return 1.0; // Normal speed
  }

  combineSegments(segments) {
    return segments.map(segment => ({
      text: segment.content.replace(/\[FAST\]/g, ''),
      speed: segment.speed || 1.0
    }));
  }
}