#!/usr/bin/env node

// Suppress punycode deprecation warning
process.removeAllListeners('warning');
process.on('warning', (warning) => {
  if (warning.name !== 'DeprecationWarning' || !warning.message.includes('punycode')) {
    console.warn(warning.message);
  }
});

import { Command } from 'commander';
import fs from 'fs/promises';
import path from 'path';
import readline from 'readline';
import chalk from 'chalk';
import { MarkdownProcessor } from '../lib/markdown-processor.js';
import { AudioPlayer } from '../lib/audio-player.js';
import { UIController } from '../lib/ui-controller.js';
import { ConfigManager } from '../lib/config-manager.js';
import { OpenAIClient } from '../lib/openai-client.js';

const program = new Command();

async function getValidApiKey(ui, configManager) {
  const apiKey = await configManager.getApiKey(ui);
  if (!apiKey) {
    ui.showError('No API key provided. Exiting.');
    process.exit(1);
  }
  return apiKey;
}

program
  .name('dktk')
  .description('Doc Talk - CLI TTS utility for reading coding documents with AI preprocessing')
  .version('1.0.0')
  .argument('[file]', 'markdown file to read (optional - will show file browser if not provided)')
  .option('-s, --speed <number>', 'playback speed (0.5-2.0)', parseFloat)
  .option('-v, --voice <voice>', 'TTS voice (alloy, echo, fable, onyx, nova, shimmer, sage)')
  .option('--no-auto-speed', 'disable automatic speed adjustment for code blocks')
  .option('--skip-preprocessing', 'skip AI preprocessing (read raw markdown)')
  .option('--stream', 'enable streaming processing (faster start time)')
  .option('--stream-text', 'enable streaming text processing (shows text as it processes)')
  .action(async (file, options) => {
    const ui = new UIController();
    const configManager = new ConfigManager();
    let audioPlayer = null;

    try {
      // If no file provided, show file browser
      if (!file) {
        file = await showFileBrowser(ui);
        if (!file) {
          console.log('No file selected. Exiting.');
          return;
        }
      }
      // Setup signal handlers
      process.on('SIGINT', () => {
        if (audioPlayer) audioPlayer.stop();
        ui.cleanup();
        process.exit(0);
      });

      // Get and validate API key
      let apiKey = await getValidApiKey(ui, configManager);

      // Set environment variable for OpenAI client
      process.env.OPENAI_API_KEY = apiKey;

      // Get user settings
      const settings = await configManager.getDefaultSettings();
      const voice = options.voice || settings.voice;
      const speed = options.speed || settings.speed;

      // Load and process content
      ui.showProcessingStatus('Loading...');
      const filePath = path.resolve(file);
      const content = await fs.readFile(filePath, 'utf8');

      if (options.stream && !options.skipPreprocessing) {
        // Streaming mode
        const { StreamingProcessor } = await import('../lib/streaming-processor.js');
        const streamingProcessor = new StreamingProcessor();

        ui.stopProcessingStatus('Starting stream...');
        setupStreamingControls(ui, streamingProcessor);
        ui.showPlaybackControls();
        ui.enableRawMode(); // Enable keyboard controls
        ui.showInfo('Streaming audio...');

        await streamingProcessor.processAndStream(content, speed, voice, (progress) => {
          ui.showProgress(progress, 100, 'Progress');
        });

      } else {
        // Standard mode
        let processedContent;
        if (options.skipPreprocessing) {
          processedContent = { text: content, speed: speed };
          ui.stopProcessingStatus('Ready!');
        } else if (options.streamText) {
          // Streaming text processing mode
          const processor = new MarkdownProcessor();
          ui.stopProcessingStatus('Starting text streaming...');
          ui.showInfo('Streaming text processing...');

          let fullProcessedText = '';
          let isFirstChunk = true;

          for await (const textChunk of processor.processStreaming(content, (progress) => {
            ui.updateProcessingStatus(`Processing... ${Math.round(progress / content.length * 100)}%`);
          })) {
            fullProcessedText += textChunk;

            // Show the streaming text
            if (isFirstChunk) {
              console.log('\n--- Processed Text Stream ---');
              isFirstChunk = false;
            }
            process.stdout.write(textChunk);
          }

          console.log('\n--- End Stream ---\n');
          processedContent = { text: fullProcessedText, speed: speed };
          ui.stopProcessingStatus('Text processing complete!');
        } else {
          const processor = new MarkdownProcessor();
          processedContent = await processor.process(content);
          ui.stopProcessingStatus('Ready!');
        }

        // Generate single audio file
        ui.showProcessingStatus(`Generating audio...`);
        const openaiClient = new OpenAIClient();
        const audioBuffer = await openaiClient.generateSpeech(processedContent.text, speed, voice);
        ui.stopProcessingStatus('Audio ready!');

        // Initialize audio player and setup controls
        audioPlayer = new AudioPlayer();
        setupKeyboardControls(ui, audioPlayer);
        ui.showPlaybackControls();
        ui.enableRawMode(); // Enable keyboard controls

        ui.showInfo(`Playing audio...`);

        // Play the single audio file with timeout
        const playbackTimeout = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Playback timeout after 5 minutes')), 5 * 60 * 1000);
        });

        await Promise.race([
          audioPlayer.play(audioBuffer, speed, (progress) => {
            ui.showProgress(progress, 100, 'Progress');
          }, processedContent.text.length),
          playbackTimeout
        ]);
      }

      console.log(); // New line after progress

      ui.showSuccess('Playback completed!');

    } catch (error) {
      ui.showError(error.message);
      process.exit(1);
    } finally {
      ui.cleanup();
    }
  });

function setupKeyboardControls(ui, audioPlayer) {
  // Space - pause/resume
  ui.registerKeyHandler(' ', () => {
    const status = audioPlayer.getStatus();
    if (status.isPaused) {
      // Resume: just change state and show status (audio will continue with next chunk)
      audioPlayer.resume();
      ui.showStatus(true, false, status.speed);
    } else if (status.isPlaying) {
      // Pause: stop current audio
      audioPlayer.pause();
      ui.showStatus(false, true, status.speed);
    }
  });

  // Arrow keys for speed control (0.5x increments for more noticeable change)
  ui.registerKeyHandler('↑', () => speedAdjust(audioPlayer, ui, 0.5));
  ui.registerKeyHandler('↓', () => speedAdjust(audioPlayer, ui, -0.5));

  // q - quit
  ui.registerKeyHandler('q', () => {
    audioPlayer.stop();
    ui.cleanup();
    process.exit(0);
  });
}

function setupStreamingControls(ui, streamingProcessor) {
  // Space - pause/resume
  ui.registerKeyHandler(' ', () => {
    const status = streamingProcessor.getStatus();
    if (status.isPaused) {
      streamingProcessor.resume();
      ui.showStatus(true, false, status.speed);
    } else if (status.isPlaying) {
      streamingProcessor.pause();
      ui.showStatus(true, true, status.speed);
    }
  });

  // q - quit
  ui.registerKeyHandler('q', () => {
    streamingProcessor.stop();
    ui.cleanup();
    process.exit(0);
  });
}

function speedAdjust(audioPlayer, ui, delta) {
  const status = audioPlayer.getStatus();
  const newSpeed = Math.max(0.25, Math.min(4.0, status.speed + delta));
  audioPlayer.changeSpeed(newSpeed);
  ui.showStatus(status.isPlaying, status.isPaused, newSpeed);
}

// Config subcommand
program
  .command('config')
  .description('Manage configuration')
  .option('--reset-key', 'reset stored API key')
  .option('--set-speed <number>', 'set default speed', parseFloat)
  .action(async (options) => {
    const configManager = new ConfigManager();

    if (options.resetKey) {
      const config = await configManager.loadConfig();
      delete config.openaiApiKey;
      await configManager.saveConfig(config);
      console.log('API key reset. You will be prompted on next run.');
    }

    if (options.setSpeed) {
      await configManager.updateSettings({ defaultSpeed: options.setSpeed });
      console.log(`Default speed set to ${options.setSpeed}x`);
    }
  });

// Prompts subcommand
program
  .command('prompts')
  .description('Manage prompts')
  .option('-l, --list', 'list available prompts')
  .option('-e, --edit <name>', 'edit a prompt in text editor')
  .option('-n, --new <name>', 'create a new prompt')
  .action(async (options) => {
    const { PromptManager } = await import('../lib/prompt-manager.js');
    const promptManager = new PromptManager();

    // If no options provided, show interactive menu
    if (!options.list && !options.edit && !options.new) {
      await showPromptsMenu(promptManager);
      return;
    }

    if (options.list) {
      const prompts = await promptManager.listAvailablePrompts();
      console.log('Available prompts:');
      prompts.forEach(prompt => console.log(`  - ${prompt}`));
    }

    if (options.edit) {
      try {
        // Check if editor is available
        const editorAvailable = await promptManager.checkEditorAvailable();
        if (!editorAvailable) {
          console.log('\n⚠️  No suitable text editor found.');
          console.log('Available editors:');
          promptManager.getAvailableEditors().forEach(editor => {
            console.log(`  - ${editor.name}: ${editor.description}`);
          });
          console.log('\nInstall one of these editors or set the EDITOR environment variable.');
          return;
        }

        console.log(`✏️  Editing prompt: ${options.edit}`);
        await promptManager.editPrompt(options.edit);
        console.log(`✅ Successfully updated prompt: ${options.edit}`);
      } catch (error) {
        console.error(`❌ Error: ${error.message}`);
      }
    }

    if (options.new) {
      try {
        const editorAvailable = await promptManager.checkEditorAvailable();
        if (!editorAvailable) {
          console.log('\n⚠️  No suitable text editor found.');
          console.log('Install micro, nano, vim, or set the EDITOR environment variable.');
          return;
        }

        console.log(`✨ Creating new prompt: ${options.new}`);
        await promptManager.createNewPrompt(options.new);
        console.log(`✅ Successfully created prompt: ${options.new}`);
      } catch (error) {
        console.error(`❌ Error: ${error.message}`);
      }
    }
  });

// Costs subcommand
program
  .command('costs')
  .description('View API usage costs')
  .option('-r, --reset', 'reset cost tracking')
  .action(async (options) => {
    const { CostTracker } = await import('../lib/cost-tracker.js');
    const costTracker = new CostTracker();

    if (options.reset) {
      await costTracker.resetCosts();
      console.log('Cost tracking reset.');
      return;
    }

    const summary = await costTracker.getCostSummary();

    console.log('📊 API Cost Summary');
    console.log('===================');
    console.log(`Total spent: ${costTracker.formatCost(summary.totalCost)}`);
    console.log(`Sessions: ${summary.sessionCount}`);

    console.log('\nBreakdown by model:');
    Object.entries(summary.breakdown).forEach(([model, cost]) => {
      if (cost > 0) {
        console.log(`  ${model}: ${costTracker.formatCost(cost)}`);
      }
    });
  });

// Voice command
program
  .command('voice')
  .description('Manage voice settings')
  .action(async () => {
    const configManager = new ConfigManager();
    const settings = await configManager.getDefaultSettings();

    const voices = [
      { name: 'alloy', description: 'Balanced and versatile' },
      { name: 'echo', description: 'Male voice, good for narration' },
      { name: 'fable', description: 'Expressive and warm' },
      { name: 'onyx', description: 'Deep and authoritative' },
      { name: 'nova', description: 'Youthful and energetic' },
      { name: 'shimmer', description: 'Soft and pleasant' },
      { name: 'sage', description: 'Professional and clear (default)' }
    ];

    console.log(chalk.cyan('\n🎙️  Voice Settings'));
    console.log('==================');
    console.log(`Current voice: ${chalk.yellow(settings.voice)}\n`);

    console.log('Select a voice:');
    voices.forEach((voice, index) => {
      const current = voice.name === settings.voice ? chalk.green('●') : ' ';
      console.log(`  ${current} ${index + 1}. ${chalk.bold(voice.name)} - ${voice.description}`);
    });

    console.log('\n  0. Cancel\n');

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    const choice = await new Promise((resolve) => {
      rl.question('Enter your choice (0-7): ', (answer) => {
        rl.close();
        resolve(parseInt(answer.trim()));
      });
    });

    if (choice === 0) {
      console.log('No changes made.');
      return;
    }

    if (choice >= 1 && choice <= voices.length) {
      const selectedVoice = voices[choice - 1];
      await configManager.updateSettings({ voice: selectedVoice.name });
      console.log(`\n✅ Voice set to: ${chalk.green(selectedVoice.name)} - ${selectedVoice.description}`);
    } else {
      console.log('Invalid choice. No changes made.');
    }
  });

async function showPromptsMenu(promptManager) {
  const prompts = await promptManager.listAvailablePrompts();

  console.log(chalk.cyan('\n📝 Prompt Manager'));
  console.log('==================');

  if (prompts.length === 0) {
    console.log('No prompts found.');
    return;
  }

  console.log('\nAvailable prompts:');
  prompts.forEach((prompt, index) => {
    console.log(`  ${index + 1}. ${chalk.bold(prompt)}`);
  });

  console.log(`\n  ${prompts.length + 1}. Create new prompt`);
  console.log('  0. Cancel\n');

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  const choice = await new Promise((resolve) => {
    rl.question(`Enter your choice (0-${prompts.length + 1}): `, (answer) => {
      rl.close();
      resolve(parseInt(answer.trim()));
    });
  });

  if (choice === 0) {
    console.log('Cancelled.');
    return;
  }

  if (choice >= 1 && choice <= prompts.length) {
    const selectedPrompt = prompts[choice - 1];

    // Check if editor is available
    const editorAvailable = await promptManager.checkEditorAvailable();
    if (!editorAvailable) {
      console.log('\n⚠️  No suitable text editor found.');
      console.log('Available editors:');
      promptManager.getAvailableEditors().forEach(editor => {
        console.log(`  - ${editor.name}: ${editor.description}`);
      });
      console.log('\nInstall one of these editors or set the EDITOR environment variable.');
      return;
    }

    try {
      console.log(`\n✏️  Editing prompt: ${selectedPrompt}`);
      await promptManager.editPrompt(selectedPrompt);
      console.log(`✅ Successfully updated prompt: ${selectedPrompt}`);
    } catch (error) {
      console.error(`❌ Error: ${error.message}`);
    }

  } else if (choice === prompts.length + 1) {
    // Create new prompt
    const editorAvailable = await promptManager.checkEditorAvailable();
    if (!editorAvailable) {
      console.log('\n⚠️  No suitable text editor found.');
      console.log('Install micro, nano, vim, or set the EDITOR environment variable.');
      return;
    }

    const rl2 = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    const promptName = await new Promise((resolve) => {
      rl2.question('Enter name for new prompt: ', (answer) => {
        rl2.close();
        resolve(answer.trim());
      });
    });

    if (!promptName) {
      console.log('Invalid prompt name. Cancelled.');
      return;
    }

    try {
      console.log(`\n✨ Creating new prompt: ${promptName}`);
      await promptManager.createNewPrompt(promptName);
      console.log(`✅ Successfully created prompt: ${promptName}`);
    } catch (error) {
      console.error(`❌ Error: ${error.message}`);
    }

  } else {
    console.log('Invalid choice.');
  }
}

async function showFileBrowser(ui) {
  const fs = await import('fs/promises');

  try {
    // Get current directory files
    const files = await fs.readdir(process.cwd());

    // Filter for .md and .txt files
    const textFiles = files.filter(file => {
      const ext = path.extname(file).toLowerCase();
      return ext === '.md' || ext === '.txt';
    }).sort();

    if (textFiles.length === 0) {
      console.log(chalk.yellow('No .md or .txt files found in current directory.'));
      return null;
    }

    // If only one file, auto-select it
    if (textFiles.length === 1) {
      console.log(chalk.green(`Found one file: ${textFiles[0]} - auto-selecting it.`));
      return textFiles[0];
    }

    // Show file browser menu
    console.log(chalk.cyan('\n📂 File Browser'));
    console.log('===============');
    console.log(`Found ${textFiles.length} files in current directory:\n`);

    // Get file stats for display
    for (let i = 0; i < textFiles.length; i++) {
      const file = textFiles[i];
      try {
        const stats = await fs.stat(file);
        const sizeKB = (stats.size / 1024).toFixed(1);
        const ext = path.extname(file).toUpperCase();
        console.log(`  ${i + 1}. ${chalk.bold(file)} ${chalk.gray(`(${ext}, ${sizeKB}KB)`)}`);
      } catch {
        console.log(`  ${i + 1}. ${chalk.bold(file)}`);
      }
    }

    console.log('\n  0. Cancel\n');

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    const choice = await new Promise((resolve) => {
      rl.question(`Select a file (0-${textFiles.length}): `, (answer) => {
        rl.close();
        resolve(parseInt(answer.trim()));
      });
    });

    if (choice === 0 || isNaN(choice)) {
      return null;
    }

    if (choice >= 1 && choice <= textFiles.length) {
      const selectedFile = textFiles[choice - 1];
      console.log(chalk.green(`Selected: ${selectedFile}`));
      return selectedFile;
    } else {
      console.log(chalk.red('Invalid choice.'));
      return null;
    }

  } catch (error) {
    console.error(chalk.red(`Error reading directory: ${error.message}`));
    return null;
  }
}

program.parse();