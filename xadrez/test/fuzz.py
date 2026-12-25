import sys, json, chess, collections
ends=collections.Counter(); n=0
for line in sys.stdin:
    g=json.loads(line); b=chess.Board()
    for mv,p in zip(g['moves'],g['plies']):
        assert ' '.join(sorted(m.uci() for m in b.legal_moves))==p['legal'], b.fen()
        rep=b.is_repetition(3); fifty=b.halfmove_clock>=100
        assert p['claim']==('threefold' if rep else 'fifty' if fifty else None),(b.fen(),p['claim'])
        assert p['w']==(not b.has_insufficient_material(chess.WHITE)) and p['b']==(not b.has_insufficient_material(chess.BLACK)), b.fen()
        m=chess.Move.from_uci(mv); assert b.san(m)==p['san'],(b.san(m),p['san']); b.push(m)
        assert b.fen(en_passant='legal')==p['after'],(b.fen(),p['after']); n+=1
    o=b.outcome(); e=g['end']
    names={'CHECKMATE':'checkmate','STALEMATE':'stalemate','INSUFFICIENT_MATERIAL':'dead','FIVEFOLD_REPETITION':'fivefold','SEVENTYFIVE_MOVES':'seventyfive'}
    if o is None and e and e['reason']=='dead': ends['muralha']+=1; print('sealed',b.fen()); continue
    assert (names[o.termination.name] if o else None)==(e['reason'] if e else None),(b.fen(),o,e)
    if o and o.winner is not None: assert (o.winner==chess.WHITE)==(e['winner']=='w')
    ends[e['reason'] if e else 'limite']+=1
print(n,'lances conferidos',dict(ends))
