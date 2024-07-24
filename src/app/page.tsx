'use client';

import React from 'react';
import { nanoid } from 'nanoid';
import Tone from '../components/Tone';
import colors from '../data/colors.json';
import Canvas from '@/components/Canvas';

export default function Home() {
    const [mainColor, setMainColor] = React.useState<string>(`#2cb67d`);
    const [palette, setPalette] = React.useState<React.JSX.Element[]>([]);
    
    React.useEffect(() => {
        const initPalette = colors.map(color => <Tone
            key={nanoid()}
            color={color}
            setMainColor={setMainColor}
        >
            {color}
        </Tone>);
        
        // getColors(path.join(__dirname, 'butterfly.png')).then(colors => {
        //     console.log(colors);
        // });
        
        // analyzeImage()
        //     .then(result => {
        //         console.log(result);
        //     });
        
        setPalette(initPalette);
    }, []);
    
    const addNewColor = () => {
        const colorInput: HTMLElement | null = document.getElementById(`input__color`);

        if (colorInput?.value && colorInput?.value.length < 8) {
            setPalette([...palette, <Tone
                key={nanoid()}
                color={colorInput?.value}
                setMainColor={setMainColor}
            >
                {colorInput?.value}
            </Tone>]);
        }
    };
    
    return <React.Fragment>
        <div className="App">
            <div className="page">
                <div className="page__content"
                     style={{
                         transition: `0.2s linear`,
                         borderColor: mainColor,
                         boxShadow: `3px 3px 15px ${mainColor}, -3px -3px 15px ${mainColor}`
                     }}
                >
                    <div className="color__table" id="table__color">
                        {palette}
                    </div>
                </div>
                <aside className="page__sidebar" style={{ borderColor: mainColor, transition: `0.2s linear` }}>
                    <div className="sidebar__content" style={{ color: mainColor }}>
                        <p className="sidebar__title">Le-palette</p>
                        <div className="sidebar__input__box">
                            <input className="sidebar__input"
                                   style={{ color: mainColor }}
                                   id="input__color"
                                   maxLength={7}
                                   type="text"
                            />
                            <p className="input__label">Цвет</p>
                        </div>
                        <button className="sidebar__button"
                                style={{ color: mainColor }}
                                onClick={addNewColor}
                        >
                            Сделать мир чуточку лучше
                        </button>
                        <p id={'buffer'}/>
                    </div>
                </aside>
            </div>
            
            <Canvas />
        </div>
    </React.Fragment>;
}
