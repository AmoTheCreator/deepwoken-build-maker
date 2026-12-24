#!/usr/bin/env python3
"""
Deepwoken Meta-Builder 4-bit QLoRA Fine-Tuning Script (Unsloth -> GGUF -> Ollama)
---------------------------------------------------------------------------------
Fits comfortably in 8–12 GB VRAM using Unsloth 4-bit QLoRA on Qwen2.5-7B-Instruct
(or Qwen3-8B). Loads data/training/deepwoken_meta_train.jsonl exported by
`npm run export:training`, trains a LoRA adapter on verified 30-day meta builds,
and exports a quantized Q4_K_M GGUF + Ollama Modelfile (`deepwoken-meta-builder`).

Prerequisites:
    pip install "unsloth[colab-new] @ git+https://github.com/unslothai/unsloth.git"
    pip install --no-deps trl peft accelerate bitsandbytes datasets

Usage:
    npm run export:training
    python3 scripts/train-lora.py --model unsloth/Qwen2.5-7B-Instruct-bnb-4bit --epochs 3
    ollama create deepwoken-meta-builder -f data/training/output/Modelfile

Then set in .env.local:
    AI_PROVIDER=ollama
    AI_BASE_URL=http://localhost:11434/v1
    AI_MODEL=deepwoken-meta-builder
    MOCK_AI=false
"""

import argparse
from pathlib import Path


def parse_args():
    parser = argparse.ArgumentParser(description="Fine-tune Deepwoken Meta Builder with Unsloth 4-bit QLoRA")
    parser.add_argument(
        "--model",
        default="unsloth/Qwen2.5-7B-Instruct-bnb-4bit",
        help="Base 4-bit model (e.g. unsloth/Qwen2.5-7B-Instruct-bnb-4bit or unsloth/Qwen3-8B-unsloth-bnb-4bit)",
    )
    parser.add_argument("--train-file", default="data/training/deepwoken_meta_train.jsonl")
    parser.add_argument("--val-file", default="data/training/deepwoken_meta_val.jsonl")
    parser.add_argument("--out-dir", default="data/training/output")
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--lr", type=float, default=2e-4)
    parser.add_argument("--max-seq-len", type=int, default=2048)
    parser.add_argument("--quant", default="q4_k_m", help="GGUF quantization method for Ollama export")
    return parser.parse_args()


def main():
    args = parse_args()
    train_path = Path(args.train_file)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    if not train_path.exists():
        raise FileNotFoundError(
            f"Training file {train_path} not found. Run `npm run export:training` first."
        )

    # Deferred imports so --help works without GPU packages installed
    from datasets import load_dataset
    from trl import SFTTrainer
    from transformers import TrainingArguments
    from unsloth import FastLanguageModel

    print(f"[deepwoken-lora] Loading base 4-bit model: {args.model}")
    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=args.model,
        max_seq_length=args.max_seq_len,
        dtype=None,
        load_in_4bit=True,
    )

    model = FastLanguageModel.get_peft_model(
        model,
        r=16,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        lora_alpha=16,
        lora_dropout=0.0,
        bias="none",
        use_gradient_checkpointing="unsloth",
        random_state=42,
    )

    dataset = load_dataset("json", data_files={"train": str(train_path)}, split="train")

    def format_chat(examples):
        texts = [
            tokenizer.apply_chat_template(msgs, tokenize=False, add_generation_prompt=False)
            for msgs in examples["messages"]
        ]
        return {"text": texts}

    dataset = dataset.map(format_chat, batched=True)

    trainer = SFTTrainer(
        model=model,
        tokenizer=tokenizer,
        train_dataset=dataset,
        dataset_text_field="text",
        max_seq_length=args.max_seq_len,
        dataset_num_proc=2,
        args=TrainingArguments(
            per_device_train_batch_size=2,
            gradient_accumulation_steps=4,
            warmup_steps=5,
            num_train_epochs=args.epochs,
            learning_rate=args.lr,
            fp16=not model.config.torch_dtype == "bfloat16",
            logging_steps=1,
            optim="adamw_8bit",
            weight_decay=0.01,
            lr_scheduler_type="cosine",
            seed=42,
            output_dir=str(out_dir / "checkpoints"),
        ),
    )

    print("[deepwoken-lora] Starting 4-bit QLoRA training...")
    trainer.train()

    adapter_dir = out_dir / "lora_adapter"
    model.save_pretrained(str(adapter_dir))
    tokenizer.save_pretrained(str(adapter_dir))
    print(f"[deepwoken-lora] Saved LoRA adapter to {adapter_dir}")

    gguf_dir = out_dir / "gguf"
    print(f"[deepwoken-lora] Exporting quantized GGUF ({args.quant}) to {gguf_dir}...")
    model.save_pretrained_gguf(str(gguf_dir), tokenizer, quantization_method=args.quant)

    modelfile_path = out_dir / "Modelfile"
    modelfile_path.write_text(
        f'FROM ./gguf/unsloth.{args.quant.upper()}.gguf\n'
        'PARAMETER temperature 0.2\n'
        'PARAMETER num_ctx 4096\n'
        'SYSTEM """You are the Deepwoken Build Strategist trained on verified 30-day meta builds. '
        'Always output strictly valid JSON build blueprints with proven Pre-Shrine and Post-Shrine stat cores '
        'and high-pickrate meta talents. Never compute raw Shrine averages yourself."""\n',
        encoding="utf-8",
    )
    print(f"[deepwoken-lora] Wrote Ollama Modelfile to {modelfile_path}")
    print("\nNext steps:")
    print(f"  ollama create deepwoken-meta-builder -f {modelfile_path}")
    print("  Set AI_PROVIDER=ollama AI_MODEL=deepwoken-meta-builder MOCK_AI=false in .env.local")


if __name__ == "__main__":
    main()
