"""Internal legacy calculations from Zio-Quant 9d7ae84."""
import pandas as pd

def atr_pct(df, n=14):
    """ATR Wilder dibagi close, dalam persen."""
    c1 = df["Close"].shift(1)
    tr = pd.concat([df["High"] - df["Low"], (df["High"] - c1).abs(), (df["Low"] - c1).abs()], axis=1).max(axis=1)
    tr.iloc[0] = df["High"].iloc[0] - df["Low"].iloc[0]
    atr = tr.ewm(alpha=1 / n, adjust=False).mean()
    return atr / df["Close"] * 100
