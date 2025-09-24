# dev-tts

A command-line TTS utility for reading coding documents with AI preprocessing. Designed specifically for developers who want to listen to AI-generated coding documentation while multitasking.

## Features

- 🧠 **AI Preprocessing**: Uses GPT-4 to convert technical markdown into listener-friendly format
- 🎯 **Code Block Analysis**: Describes code functionality and algorithms instead of reading raw code
- ⚡ **Smart Speed Control**: Auto-adjusts speed for different content types
- 🎮 **Live Playback Controls**: Pause, resume, and adjust speed during playback
- 📊 **Progress Indicators**: Visual progress bars and status updates
- ⚙️ **Easy Setup**: Auto-detects or prompts for OpenAI API key

## Installation

### Via npm (Global)
```bash
npm install -g dev-tts
```

### Via Homebrew (Coming Soon)
```bash
brew tap yourusername/dev-tts
brew install dev-tts
```

### Manual Installation
```bash
git clone https://github.com/yourusername/dev-tts.git
cd dev-tts
npm install
npm link
```

## Setup

1. Get an OpenAI API key from [OpenAI Platform](https://platform.openai.com/)

2. Either set it as an environment variable:
   ```bash
   export OPENAI_API_KEY="your-api-key-here"
   ```

3. Or run `dev-tts` and enter it interactively on first launch (it will be saved for future use)

## Usage

### Basic Usage
```bash
dev-tts document.md
```

### With Options
```bash
# Custom speed
dev-tts document.md --speed 1.2

# Different voice
dev-tts document.md --voice nova

# Skip AI preprocessing (read raw markdown)
dev-tts document.md --skip-preprocessing

# Disable auto speed-up for code blocks
dev-tts document.md --no-auto-speed
```

### Playback Controls (During Playback)
- **Space** - Pause/Resume
- **+** or **=** - Speed up (max 2.0x)
- **-** - Slow down (min 0.5x)
- **q** - Quit
- **Ctrl+C** - Force exit

### Configuration
```bash
# Reset stored API key
dev-tts config --reset-key

# Set default playback speed
dev-tts config --set-speed 1.2
```

## How It Works

1. **Content Analysis**: Reads your markdown file and identifies different content types
2. **AI Preprocessing**: Uses GPT-4 to:
   - Describe code blocks instead of reading them verbatim
   - Convert technical jargon to listener-friendly language
   - Add natural transitions between sections
   - Mark content for different playback speeds
3. **Smart Synthesis**: Generates speech with appropriate speeds:
   - Normal speed for explanatory content
   - Faster speed for code summaries and technical lists
   - User-adjustable speed controls
4. **Interactive Playback**: Live controls for pause/resume and speed adjustment

## Examples

### Code Block Transformation
**Before** (raw markdown):
```javascript
function binarySearch(arr, target) {
  let left = 0, right = arr.length - 1;
  while (left <= right) {
    const mid = Math.floor((left + right) / 2);
    if (arr[mid] === target) return mid;
    if (arr[mid] < target) left = mid + 1;
    else right = mid - 1;
  }
  return -1;
}
```

**After** (preprocessed for TTS):
> "This code block implements a binary search algorithm that efficiently finds elements in a sorted array using a divide-and-conquer approach. It maintains left and right pointers and repeatedly narrows the search space by comparing the middle element with the target value."

## Supported Voices
- `alloy` (default)
- `echo`
- `fable`
- `onyx`
- `nova`
- `shimmer`

## Configuration File
Settings are stored in `~/.dev-tts/config.json`:
```json
{
  "openaiApiKey": "your-key-here",
  "defaultSpeed": 1.0,
  "voice": "onyx",
  "autoSpeedUp": true,
  "fastSpeedMultiplier": 1.4
}
```

## Troubleshooting

### Audio Issues on macOS
The tool uses `afplay` on macOS. If you encounter audio issues, ensure your system audio is working correctly.

### API Key Issues
- Ensure your OpenAI API key is valid and has sufficient credits
- Check that the key has access to both GPT-4 and TTS APIs
- Use `dev-tts config --reset-key` to enter a new key

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## License

MIT License - see LICENSE file for details.