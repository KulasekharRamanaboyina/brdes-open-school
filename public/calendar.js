document.addEventListener(
  "click",
  (event) => {
    const trigger = event.target.closest(
      ".control [data-calendar], .control input[type=date]",
    );
    if (!trigger) return;
    const field = trigger.parentElement.querySelector("input");
    if (field.disabled || field.readOnly) return;
    event.preventDefault();
    event.stopPropagation();
    const now = today(),
      initial = field.value || now;
    let cursor = new Date(initial + "T00:00:00Z");
    const panel = document.createElement("dialog");
    panel.className = "calendar";
    panel.setAttribute("aria-labelledby", "calendar-title");
    const action = (id, label, symbol) =>
      '<button type="button" class="' +
      id +
      '" aria-label="' +
      label +
      '">' +
      icon(symbol) +
      "</button>";
    panel.innerHTML =
      '<div class="cal-head"><strong id="calendar-title"></strong>' +
      action("dismiss", "Close calendar", "x") +
      '</div><div class="cal-nav">' +
      action("prior", "Previous month", "chevron-left") +
      '<select aria-label="Month"></select><select aria-label="Year"></select>' +
      action("next", "Next month", "chevron-right") +
      '</div><div class="cal-week">' +
      ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]
        .map((day) => "<span>" + day + "</span>")
        .join("") +
      '</div><div class="cal-days"></div><div class="cal-actions"><button type="button" class="clear">Clear</button><button type="button" class="today">Today</button></div>';
    const find = (selector) => panel.querySelector(selector);
    find("strong").textContent = field.closest("label").firstChild.textContent;
    const [month, year] = panel.querySelectorAll("select");
    const grid = find(".cal-days");
    for (let i = 0; i < 12; i++)
      month.add(
        new Option(
          new Date(2000, i, 1).toLocaleString("en", {
            month: window.innerWidth < 380 ? "short" : "long",
          }),
          i,
        ),
      );
    function render() {
      const y = cursor.getUTCFullYear(),
        m = cursor.getUTCMonth();
      if (
        !year.options.length ||
        y < Number(year.options[0].value) ||
        y > Number(year.lastElementChild.value)
      ) {
        year.replaceChildren();
        const current = Number(now.slice(0, 4));
        for (
          let i = Math.max(1, Math.min(current - 120, y - 10));
          i <= Math.min(9999, Math.max(current + 30, y + 10));
          i++
        )
          year.add(new Option(i, i));
      }
      month.value = m;
      year.value = y;
      const date = new Date(cursor);
      date.setUTCDate(1);
      grid.replaceChildren();
      while (date.getUTCMonth() === m) {
        const iso = date.toISOString().slice(0, 10);
        const day = document.createElement("button");
        day.type = "button";
        day.dataset.date = iso;
        day.textContent = date.getUTCDate();
        if (date.getUTCDate() === 1)
          day.style.gridColumnStart = date.getUTCDay() + 1;
        day.setAttribute(
          "aria-label",
          date.toLocaleDateString("en-IN", {
            dateStyle: "full",
            timeZone: "UTC",
          }),
        );
        day.setAttribute("aria-pressed", iso === field.value);
        if (iso === now) day.setAttribute("aria-current", "date");
        day.tabIndex = date.getUTCDate() === cursor.getUTCDate() ? 0 : -1;
        grid.append(day);
        date.setUTCDate(date.getUTCDate() + 1);
      }
    }
    function changeMonth(offset) {
      cursor.setUTCFullYear(
        Number(year.value),
        Number(month.value) + offset,
        1,
      );
      render();
    }
    function choose(value) {
      field.value = value;
      panel.close();
      for (const type of ["input", "change"])
        field.dispatchEvent(new Event(type, { bubbles: true }));
    }
    month.onchange = year.onchange = () => changeMonth(0);
    find(".prior").onclick = () => changeMonth(-1);
    find(".next").onclick = () => changeMonth(1);
    find(".dismiss").onclick = () => panel.close();
    find(".today").onclick = () => choose(now);
    find(".clear").onclick = () => choose("");
    grid.onclick = (e) => {
      if (e.target.dataset.date) choose(e.target.dataset.date);
    };
    grid.onkeydown = (e) => {
      const offset = {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -7,
        ArrowDown: 7,
      }[e.key];
      if (!offset) return;
      e.preventDefault();
      cursor.setUTCDate(cursor.getUTCDate() + offset);
      render();
      grid.querySelector('[tabindex="0"]').focus();
    };
    panel.onclick = (e) => {
      e.stopPropagation();
      if (e.target !== panel) return;
      const box = panel.getBoundingClientRect();
      if (
        e.clientX < box.left || e.clientX > box.right ||
        e.clientY < box.top || e.clientY > box.bottom
      ) panel.close();
    };
    panel.onclose = () => panel.remove();
    document.body.append(panel);
    render();
    draw();
    panel.showModal();
    grid.querySelector('[tabindex="0"]').focus();
  },
  true,
);
