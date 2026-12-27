class PlayerInterface:
    """Base class for Pokémon Cup bots. Subclass this and implement move(self, g)."""

    def move(self, g=None):
        """Return one legal action from g.legal_actions."""
        raise NotImplementedError("Subclasses must implement move(self, g)")
