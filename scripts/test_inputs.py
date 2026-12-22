"""Explicit input requirements for tests that also serve as source audits."""


def requires_inputs(group):
    def mark(test):
        test.input_group = group
        return test
    return mark
