# Decimal grids for Risk Desk sizing

The desk sizes a linear position from the current failure floor and the user's
stop. Use the lower of usable drawdown times the selected risk fraction, the
remaining daily allowance when supplied, and the manual dollar cap when supplied.
A long structural stop snaps down to the price grid. A short structural stop
snaps up. Loss per native unit includes the resulting price distance times the
USD point value, total spread and slippage in USD, and round-trip fees.

The calculator represents finite numeric inputs as base-10 coefficients and
exponents at the price and quantity boundaries. Integer division floors the
number of quantity increments affordable within the budget. It also floors the
account quantity cap to a legal increment. Fixed-size budget stops must use a
legal quantity, and the final modeled loss must fit the dollar budget. This
keeps an exact boundary tradable and rejects an adjacent over-limit increment
without adding an epsilon to the hard limit.

The browser interface and result fields still use JavaScript numbers. Budget
stop candidates, targets, stress estimates, and separate planner engines have
their own calculations. Contract lookup timestamps must be current for fetched
specifications to contribute to a calculated status. Account confirmations
remain self-attested. A calculated result models the supplied inputs and
carries no broker execution permission.
