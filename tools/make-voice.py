"""Records the spoken alerts once, with natural Microsoft neural voices, into audio/<lang>/<CODE>.mp3.
Run after changing tools/voice-lines.json:  ~/.venvs/edge-tts/bin/python tools/make-voice.py
(needs: python3 -m venv ~/.venvs/edge-tts && ~/.venvs/edge-tts/bin/pip install edge-tts)"""
import asyncio, json, pathlib
import edge_tts

ROOT = pathlib.Path(__file__).resolve().parent.parent

async def main():
    cfg = json.loads((ROOT / 'tools' / 'voice-lines.json').read_text(encoding='utf-8'))
    for lang, lines in cfg['lines'].items():
        out = ROOT / 'audio' / lang
        out.mkdir(parents=True, exist_ok=True)
        for code, text in lines.items():
            await edge_tts.Communicate(text, cfg['voices'][lang], rate='+0%').save(str(out / f'{code}.mp3'))
            print(lang, code)

asyncio.run(main())
