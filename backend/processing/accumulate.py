from dataclasses import replace

import numpy as np

from backend import config


def split_periods(fields):
    previous = None
    for field in sorted(fields, key=lambda item: item.step):
        amount = field.values if previous is None else field.values - previous
        previous = field.values
        amount = np.where(amount < config.MIN_PRECIPITATION, 0, amount)
        yield replace(field, values=amount.astype(np.float32))
