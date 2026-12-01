// El filtro «Casa» de las pantallas de recomendaciones (?book=Winamax|Betway|Bet365): lo que no es una casa conocida es «todas» ('')
const BOOKS = ['Winamax', 'Betway', 'Bet365'];
const bookParam = v => (BOOKS.includes(v) ? v : '');

module.exports = { BOOKS, bookParam };
