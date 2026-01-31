/**
 * model-worker.cjs - Background Worker Process
 * Executes heavy AI computation using @huggingface/transformers in a separate Node.js instance.
 */

const path = require('path');
const fs = require('fs');
const { pipeline, env } = require('@huggingface/transformers');

const modelsDir = path.join(process.cwd(), 'models');
const modelId = 'onnx-community/gemma-3-1b-it-ONNX';
const modelPath = path.join(modelsDir, modelId);

const essentialFiles = [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/model_q4.onnx'
];

env.allowLocalModels = true;
env.localModelPath = modelsDir;

let generator = null;

/**
 * Validates the presence and integrity of local model files.
 * Checks for existence and non-zero file size.
 */
async function validateModel() {
  if (!fs.existsSync(modelPath)) return false;
  for (const relPath of essentialFiles) {
    const fullPath = path.join(modelPath, relPath);
    if (!fs.existsSync(fullPath) || fs.statSync(fullPath).size === 0) return false;
  }
  return true;
}

/**
 * Loads the model pipeline. If local files are invalid, it downloads from HuggingFace.
 */
async function load(isRetry = false) {
  try {
    const isValid = await validateModel();
    let loadParam = isValid ? modelPath : modelId;
    let options = {
      device: 'auto',
      dtype: 'q4',
      progress_callback: (p) => {
        process.send({ 
          type: 'status', 
          status: p.status === 'progress' ? 'downloading' : 'loading', 
          message: p.status === 'progress' 
            ? `Downloading model... (${Math.round(p.progress)}%)` 
            : `Preparing model files (${p.file || ''})...` 
        });
      }
    };

    if (!isValid) {
      if (fs.existsSync(modelPath)) fs.rmSync(modelPath, { recursive: true, force: true });
      env.allowRemoteModels = true;
      options.cache_dir = modelsDir;
    } else {
      env.allowRemoteModels = false;
    }

    generator = await pipeline('text-generation', loadParam, options);
    process.send({ type: 'loaded' });
  } catch (err) {
    if (!isRetry && !env.allowRemoteModels) {
      // If local load failed despite validation, wipe and try fresh download once
      if (fs.existsSync(modelPath)) fs.rmSync(modelPath, { recursive: true, force: true });
      return await load(true);
    }
    process.send({ type: 'error', error: err.message });
  }
}

/**
 * Handles text generation. Applies chat templates and sampling parameters for quality.
 */
async function generate(messages) {
  try {
    if (!generator) throw new Error('Generator not ready');
    
    // Apply Gemma-specific chat template for proper turn-based conversation
    const tokenizer = generator.tokenizer;
    const formattedPrompt = tokenizer.apply_chat_template(messages, {
      tokenize: false,
      add_generation_prompt: true,
    });

    const output = await generator(formattedPrompt, { 
      max_new_tokens: 1024,
      do_sample: true,
      temperature: 0.7,
      top_p: 0.9,
      repetition_penalty: 1.2, // Prevents repetitive loops like "You you you..."
      return_full_text: false 
    });
    
    process.send({ type: 'generated', response: output[0].generated_text.trim() });
  } catch (err) {
    process.send({ type: 'error', error: err.message });
  }
}

process.on('message', async (msg) => {
  if (msg.command === 'load') await load();
  else if (msg.command === 'generate') await generate(msg.payload.prompt);
});

/**
 * Self-guard mechanism: If the parent process (Electron) dies unexpectedly,
 * the worker will detect the orphaned state and exit.
 */
setInterval(() => {
  try {
    if (process.ppid === 1 || !process.connected) {
      process.exit(0);
    }
  } catch (e) {
    process.exit(1);
  }
}, 2000);