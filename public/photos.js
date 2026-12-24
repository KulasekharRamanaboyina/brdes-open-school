function avatar(person, large = false) {
  const css = "avatar" + (large ? " portrait" : "");
  if (person.photoVersion)
    return (
      '<img loading="lazy" class="' +
      css +
      '" src="/photo/' +
      person.id +
      "?v=" +
      person.photoVersion +
      '" alt="Profile picture">'
    );
  const initials = (person.name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join("");
  return (
    '<span class="' +
    css +
    '" aria-hidden="true">' +
    (esc(initials) || icon("user-round")) +
    "</span>"
  );
}
function photoPicker(person) {
  return `<div class="photo-picker"><div class="preview">${avatar(person, true)}</div>
 <div><b>Profile picture</b>
 <input id="picture" type="file" accept="image/jpeg,image/png,image/webp" hidden>
 <div class="photo-actions">${btn("choosePhoto", person.photoVersion ? "Replace" : "Upload", "image-plus", "", "choose-file")}
 <button data-act="removePhoto" type="button" class="link" ${person.photoVersion ? "" : "hidden"}>Remove</button></div></div></div>`;
}
function handlePhotoButton(act) {
  if (act === "choosePhoto") $("#picture").click();
  if (act === "removePhoto") {
    const file = $("#picture");
    file.value = "";
    file.form.photo = null;
    $(".preview").innerHTML = avatar({}, true);
    $('[data-act="removePhoto"]').hidden = true;
    $('[data-act="choosePhoto"] span').textContent = "Upload";
    draw();
  }
}
document.addEventListener("change", async (e) => {
  const input = e.target;
  if (input.id !== "picture" || !input.files.length) return;
  const file = input.files[0],
    form = input.form;
  const url = URL.createObjectURL(file);
  const controls = form.querySelectorAll("button");
  controls.forEach((b) => (b.disabled = true));
  try {
    if (file.size > 12 * 1024 * 1024)
      throw Error("Select a photo under 12 MB.");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
      throw Error("Select a JPEG, PNG or WebP image.");
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!input.isConnected) return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 256, 256);
    const side = Math.min(image.width, image.height);
    ctx.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
    form.photo = canvas.toDataURL("image/jpeg", 0.87);
    $(".preview").innerHTML =
      '<img class="avatar portrait" alt="Photo preview" src="' +
      form.photo +
      '">';
    $('[data-act="removePhoto"]').hidden = false;
    $('[data-act="choosePhoto"] span').textContent = "Replace";
    modal.querySelector(".error")?.remove();
  } catch (err) {
    if (input.isConnected)
      toast(
        err.name === "EncodingError"
          ? "Unable to read this image. Choose another photo."
          : err.message,
      );
  } finally {
    URL.revokeObjectURL(url);
    input.value = "";
    controls.forEach((b) => (b.disabled = false));
  }
});
