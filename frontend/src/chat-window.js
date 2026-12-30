const HISTORY = 6;
const MAX_TURN = 2000;

export class ChatWindow {
  constructor(root, { send, place }) {
    this.root = root;
    this.send = send;
    this.place = place;
    this.history = [];
    this.log = root.querySelector(".log");
    this.form = root.querySelector("form");
    this.input = this.form.querySelector("input");
    this.button = this.form.querySelector("button");
    this.form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.ask();
    });
    root.querySelector(".close").addEventListener("click", () => root.close());
  }

  open() {
    const place = this.place();
    this.root.querySelector(".place").textContent = place
      ? `Точка на карте: ${place.lat.toFixed(2)}, ${place.lon.toFixed(2)}`
      : "Точка на карте не выбрана. Можно спросить про крупный город.";
    this.root.showModal();
    this.input.focus();
  }

  add(className, text) {
    const message = document.createElement("p");
    message.className = className;
    message.textContent = text;
    this.log.append(message);
    this.log.scrollTop = this.log.scrollHeight;
    return message;
  }

  async ask() {
    const text = this.input.value.trim();
    if (!text || this.button.disabled) return;
    this.button.disabled = true;
    this.input.value = "";
    this.add("question", text);
    const reply = this.add("answer", "Думаю…");
    try {
      const answer = await this.send({
        text,
        history: this.history,
        place: this.place(),
        utc_offset: -new Date().getTimezoneOffset() / 60,
      });
      reply.textContent = answer;
      this.history = [
        ...this.history,
        { role: "user", content: text },
        { role: "assistant", content: answer.slice(0, MAX_TURN) },
      ].slice(-HISTORY);
    } catch (error) {
      reply.className = "error";
      reply.textContent = error.message;
      this.input.value ||= text;
    } finally {
      this.button.disabled = false;
      this.log.scrollTop = this.log.scrollHeight;
      this.input.focus();
    }
  }
}
