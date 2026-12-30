import json
import logging
import os
import urllib.request

log = logging.getLogger(__name__)

TIMEOUT = 20
MAX_LENGTH = 3500


def send(text):
    token = os.environ.get("TELEGRAM_TOKEN")
    chat = os.environ.get("TELEGRAM_CHAT_ID")
    if not token or not chat:
        log.warning("Telegram не настроен, сообщение только в журнале: %s", text)
        return True
    request = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/sendMessage",
        data=json.dumps({"chat_id": chat, "text": f"Jelmaya: {text}"[:MAX_LENGTH]}).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT):
            return True
    except Exception as error:
        log.error("Сообщение в Telegram не отправлено: %s", type(error).__name__)
        return False


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    raise SystemExit(0 if send("проверка сообщений") else 1)
