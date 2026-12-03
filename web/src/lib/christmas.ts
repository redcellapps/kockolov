/** LEGO adventski kalendari i božićni setovi (/bozic); the page stays, the menu link and home strip only until Orthodox Christmas */
const LINK_UNTIL = Date.parse('2027-01-08T00:00:00+01:00');

/** The "Božić" link in the menu and the strip on the home page show until 7 January */
export const showChristmas = (now = Date.now()) => now < LINK_UNTIL;
