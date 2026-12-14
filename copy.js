document.querySelectorAll("button[data-copy]").forEach(button => {
  const draft = document.getElementById(button.dataset.copy);
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(draft.value);
      button.textContent = "Email copied";
      setTimeout(() => button.textContent = "Copy email", 2500);
    } catch {
      draft.hidden = false;
      draft.focus();
      draft.select();
      button.textContent = "Select text and copy";
    }
  });
});
