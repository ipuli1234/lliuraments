# Lliuraments CLI

A minimal command-line program that talks to the Lliuraments data using function calling.

## Requirements

- Node.js 20 or newer
- No dependencies

## Run

Ask a question by passing it after `--`:

```bash
cd cli
npm start -- "question"
```

For example:

```bash
npm start -- "Quantes pràctiques té pendents Anna?"
```

Without a question the program prints its usage and exits.
