/* Live FAQ search: questions and answers */
const faqSearch = document.getElementById('faq-search');
const faqClear = document.getElementById('faq-clear');
const faqStatus = document.getElementById('faq-status');
const faqEmpty = document.getElementById('faq-empty');
const faqItems = Array.from(document.querySelectorAll('.faq-list details'));

function normalizeFaqText(value) {
    return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function filterFaq() {
    const terms = normalizeFaqText(faqSearch.value).split(' ').filter(Boolean);
    let count = 0;

    faqItems.forEach(item => {
        const content = normalizeFaqText(item.textContent);
        const matches = terms.every(term => content.includes(term));

        item.hidden = !matches;

        if (matches) {
            count += 1;
        }
    });

    faqStatus.textContent = `${count} of ${faqItems.length} questions`;
    faqEmpty.hidden = count !== 0;
}

faqSearch.addEventListener('input', filterFaq);
faqClear.addEventListener('click', () => {
    faqSearch.value = '';
    filterFaq();
    faqSearch.focus();
});

document.querySelector('.faq-controls').hidden = false;
filterFaq();
