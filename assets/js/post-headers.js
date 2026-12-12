function registerPostHeaders() {
  const headers = Array.from(document.querySelectorAll('.post-group-title'));
  const currentSection = document.getElementById('current-section');
  const postSortCategory = document.getElementById('post-sort-category');
  const allPosts = document.getElementById('all-posts');
  const sortByCategory = document.getElementById('sort-by-category');

  if (!headers.length || !currentSection || !postSortCategory || !allPosts || !sortByCategory) {
    return;
  }

  function getOffsetTop(el) {
    return el.getBoundingClientRect().top + window.scrollY;
  }

  const handleScroll = throttle(() => {
    const scrollPos = window.scrollY;

    if (getOffsetTop(allPosts) >= scrollPos) {
      currentSection.textContent = '按时间显示';
    }

    if (getOffsetTop(sortByCategory) <= scrollPos + 5) {
      postSortCategory.textContent = '切换按时间显示';
      postSortCategory.setAttribute('href', '#sort-by-date');
    } else {
      postSortCategory.textContent = '切换按分类显示';
      postSortCategory.setAttribute('href', '#sort-by-category');
    }

    for (let i = 0; i < headers.length; i++) {
      const thisHeader = headers[i];
      const nextHeader = headers[i + 1];

      if (getOffsetTop(thisHeader) <= scrollPos + 5) {
        if (!nextHeader || getOffsetTop(nextHeader) >= scrollPos) {
          currentSection.textContent = thisHeader.textContent;
        }
      }
    }
  }, CONFIG.SCROLL_THROTTLE);

  window.addEventListener('scroll', handleScroll, { passive: true });
}
