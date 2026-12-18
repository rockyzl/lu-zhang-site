export function initSemReplay(root: HTMLElement) {
  const one = <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const player = one("[data-player]");
  const template = one<HTMLTemplateElement>("[data-media]");
  let video: HTMLVideoElement | undefined;
  root.querySelectorAll<HTMLAnchorElement>("[data-start]").forEach(link => {
    link.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      if (!video) {
        player.replaceChildren(template.content.cloneNode(true));
        video = one<HTMLVideoElement>(".sem-player video");
        video.addEventListener("error", () => { one("[data-play-error]").hidden = false; });
      }
      const start = Number(link.dataset.start);
      video.currentTime = start;
      video.play().catch(error => {
        // Keep the native control available if a browser requires a second tap.
        if (error.name === "NotSupportedError") one("[data-play-error]").hidden = false;
      });
      if (player.getBoundingClientRect().top < 0) player.scrollIntoView({block:"center"});
      if (event.detail === 0) video.focus();
    });
  });

  const distance = one<HTMLInputElement>("#sem-distance");
  const ring = one<SVGCircleElement>("[data-ring]");
  const ray = one<SVGLineElement>("[data-ray]");
  const mark = one<SVGLineElement>("[data-mark]");
  function setRadius() {
    const nm = distance.valueAsNumber;
    const px = nm / Number(distance.dataset.pixel);
    ring.setAttribute("r", String(px));
    ray.setAttribute("x2", String(Number(ray.getAttribute("x1")) + px));
    mark.setAttribute("x1", String(nm * 2));
    mark.setAttribute("x2", String(nm * 2));
    one("[data-radius]").textContent = nm + " nm";
    distance.setAttribute("aria-valuetext", nm + " nm");
  }
  distance.addEventListener("input", setRadius);
  setRadius();

  const options = [...root.querySelectorAll<HTMLButtonElement>("[data-select]")];
  const profiles = [...root.querySelectorAll<SVGPolylineElement>("[data-ref]")];
  const reveal = one<HTMLButtonElement>("[data-reveal]");
  const result = one("#sem-result");
  let choice = options.findIndex(button => button.getAttribute("aria-pressed") === "true");
  function show(index: number) {
    const fitted = index === options.length;
    if (!fitted) choice = index;
    profiles.forEach((line,i) => line.setAttribute("visibility", i === index ? "visible" : "hidden"));
    options.forEach((button,i) => button.setAttribute("aria-pressed", String(i === index)));
    one("[data-angle]").textContent = profiles[index].dataset.degrees + "°";
    one("[data-error-value]").textContent = profiles[index].dataset.error!;
    result.hidden = !fitted;
    reveal.setAttribute("aria-expanded", String(fitted));
    reveal.textContent = (fitted ? reveal.dataset.hide : reveal.dataset.show)!;
  }
  options.forEach((button,i) => button.addEventListener("click", () => show(i)));
  reveal.addEventListener("click", () => show(result.hidden ? options.length : choice));
  show(choice);
}
