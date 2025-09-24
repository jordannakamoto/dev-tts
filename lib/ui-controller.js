import chalk from 'chalk';
import ora from 'ora';
import ProgressBar from 'progress';
import readline from 'readline';
import keypress from 'keypress';

export class UIController {
  constructor() {
    this.spinner = null;
    this.progressBar = null;
    this.keyHandlers = new Map();
    this.keyboardSetup = false;
    this.rawModeEnabled = false;
  }

  setupKeyboard() {
    if (this.keyboardSetup) return;

    // Make stdin emit keypress events
    keypress(process.stdin);

    process.stdin.on('keypress', (ch, key) => {
      if (!this.rawModeEnabled) return;

      if (key) {
        // Handle Ctrl+C
        if (key.ctrl && key.name === 'c') {
          this.cleanup();
          process.exit();
        }

        // Handle space
        if (key.name === 'space') {
          const handler = this.keyHandlers.get(' ');
          if (handler) {
            handler();
            return;
          }
        }

        // Handle arrow keys
        if (key.name === 'up') {
          const handler = this.keyHandlers.get('↑');
          if (handler) {
            handler();
            return;
          }
        }
        if (key.name === 'down') {
          const handler = this.keyHandlers.get('↓');
          if (handler) {
            handler();
            return;
          }
        }

        // Handle other keys
        if (key.name === 'q') {
          const handler = this.keyHandlers.get('q');
          if (handler) {
            handler();
            return;
          }
        }
      }
    });

    this.keyboardSetup = true;
  }

  enableRawMode() {
    if (!this.keyboardSetup) {
      this.setupKeyboard();
    }

    if (process.stdin.setRawMode && !this.rawModeEnabled) {
      process.stdin.setRawMode(true);
      process.stdin.resume();
      this.rawModeEnabled = true;
      console.log(chalk.gray('Keyboard controls active'));
    }
  }

  disableRawMode() {
    if (process.stdin.setRawMode && this.rawModeEnabled) {
      process.stdin.setRawMode(false);
      this.rawModeEnabled = false;
    }
  }

  registerKeyHandler(key, handler) {
    this.keyHandlers.set(key, handler);
  }

  showProcessingStatus(message) {
    this.spinner = ora({
      text: chalk.cyan(message),
      spinner: 'dots'
    }).start();
  }

  updateProcessingStatus(message) {
    if (this.spinner) {
      this.spinner.text = chalk.cyan(message);
    }
  }

  stopProcessingStatus(message = null) {
    if (this.spinner) {
      if (message) {
        this.spinner.succeed(chalk.green(message));
      } else {
        this.spinner.stop();
      }
      this.spinner = null;
    }
  }

  showProgress(current, total, label = 'Progress') {
    if (!this.progressBar) {
      this.progressBar = new ProgressBar(
        `${chalk.cyan(label)} [:bar] :percent`,
        {
          complete: '█',
          incomplete: '░',
          width: 40,
          total: total
        }
      );
    }
    this.progressBar.update(current / total);
  }

  showPlaybackControls() {
    console.log(chalk.yellow('\n┌─ Playback Controls ────────────────┐'));
    console.log(chalk.gray('│  ⎵ Space    │ Pause/Resume         │'));
    console.log(chalk.gray('│  ↑ Up       │ Speed up (+0.5x)     │'));
    console.log(chalk.gray('│  ↓ Down     │ Slow down (-0.5x)    │'));
    console.log(chalk.gray('│  q Quit     │ Exit playback        │'));
    console.log(chalk.gray('│  ^C         │ Force exit           │'));
    console.log(chalk.yellow('└────────────────────────────────────┘\n'));
  }

  showStatus(isPlaying, isPaused, speed) {
    const status = isPaused ?
      chalk.yellow('⏸️  PAUSED') :
      isPlaying ?
        chalk.green('▶️  PLAYING') :
        chalk.gray('⏹️  STOPPED');

    const speedInfo = speed !== 1.0 ?
      chalk.cyan(` (${speed.toFixed(1)}x speed)`) :
      '';

    // Clear line and show status
    process.stdout.write('\r' + ' '.repeat(50) + '\r');
    process.stdout.write(status + speedInfo);
  }

  showError(message) {
    console.error(chalk.red('\n❌ Error:'), message);
  }

  showWarning(message) {
    console.warn(chalk.yellow('⚠️  Warning:'), message);
  }

  showSuccess(message) {
    console.log(chalk.green('✅ Success:'), message);
  }

  showInfo(message) {
    console.log(chalk.blue('ℹ️  Info:'), message);
  }

  cleanup() {
    if (this.spinner) {
      this.spinner.stop();
    }
    this.disableRawMode();
    process.stdin.pause();
    console.log(chalk.gray('\nGoodbye! 👋'));
  }
}