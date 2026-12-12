function fullScreenImages(className) {
  const fullPage = document.getElementById('fullpage');
  if (!fullPage) return;

  const imgs = document.querySelectorAll(className + ' img');

  function bindFullscreen(img) {
    if (img.dataset.fullscreenBound === 'true') return;
    const naturalWidth = img.naturalWidth;
    const naturalHeight = img.naturalHeight;
    const renderWidth = img.clientWidth;

    if (naturalWidth > renderWidth && renderWidth > 0) {
      img.dataset.fullscreenBound = 'true';
      img.style.cursor = 'pointer';
      img.addEventListener('click', function() {
        const safeUrl = img.src.replace(/"/g, '\\"');
        fullPage.style.backgroundImage = `url("${safeUrl}")`;
        fullPage.style.display = 'block';

        if (fullPage.clientHeight < naturalHeight || fullPage.clientWidth < naturalWidth) {
          fullPage.style.backgroundSize = 'contain';
        } else {
          fullPage.style.backgroundSize = 'auto';
        }

        requestAnimationFrame(() => {
          fullPage.style.opacity = '1';
        });
      });
    }
  }

  imgs.forEach((img) => {
    if (img.complete && img.naturalWidth > 0) {
      bindFullscreen(img);
    } else {
      img.addEventListener('load', () => bindFullscreen(img), { once: true });
    }
  });

  if (fullPage.dataset.escBound !== 'true') {
    fullPage.dataset.escBound = 'true';
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && fullPage.style.display === 'block') {
        closingImage(fullPage);
      }
    });
  }
}

function closingImage(element) {
  if (!element) return;
  element.style.display = 'none';
  element.style.opacity = '0';
}
